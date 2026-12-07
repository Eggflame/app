/**
 * Backfill existing Live Stripe Customers as platform Brands.
 *
 * Lists every customer in the connected Stripe account and, for each one not already
 * linked to a Brand, creates a Better Auth User + Organization + Member(owner) + Brand,
 * pulling billing details (email, name, address, currency, tax id) straight from the
 * Stripe Customer so the DB mirrors Live. It performs NO Stripe writes and sends NO email
 * (User rows are inserted directly with emailVerified, bypassing the Better Auth
 * verification/magic-link hooks). Idempotent and safe to re-run.
 *
 * Invoices/campaigns are intentionally out of scope.
 *
 * The Stripe account is whichever STRIPE_API_KEY points at — make sure it is the Live key.
 *
 * Usage:
 *   pnpm script:backfill-live-brands --dry-run            # review what would be imported
 *   pnpm script:backfill-live-brands                       # import all eligible customers
 *   pnpm script:backfill-live-brands --only cus_a,cus_b    # import only these customers
 *   pnpm script:backfill-live-brands --exclude cus_x,cus_y # import all except these
 */

import "dotenv/config";
import { getFirstStripeTaxId } from "@/features/brands/stripe";
import { logger } from "@/lib/logger";
import { clampName } from "@/lib/name-length";
import { db } from "@/lib/prisma";
import { resolveUniqueSlug } from "@/lib/slug";
import { stripe } from "@/lib/stripe";

const DRY_RUN = process.argv.includes("--dry-run");

/** Parse a comma-separated `--flag a,b,c` (or `--flag=a,b,c`) into a Set, or null if absent. */
function parseIdList(flag: string): Set<string> | null {
  const idx = process.argv.indexOf(flag);
  const inline = process.argv.find((a) => a.startsWith(`${flag}=`));
  const raw = idx !== -1 ? process.argv[idx + 1] : inline?.split("=")[1];
  if (!raw) return null;
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

const ONLY = parseIdList("--only");
const EXCLUDE = parseIdList("--exclude");

/** Map a Stripe customer address into the embedded Brand.billingAddress shape, or null. */
function toBillingAddress(
  address: import("stripe").Stripe.Address | null | undefined,
) {
  if (
    !address?.line1 ||
    !address.city ||
    !address.postal_code ||
    !address.country
  ) {
    return null;
  }
  return {
    line1: address.line1,
    line2: address.line2 ?? null,
    city: address.city,
    state: address.state ?? null,
    postalCode: address.postal_code,
    country: address.country,
  };
}

async function ensureUser(email: string, name: string): Promise<string> {
  const existing = await db.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    logger.warn({ email }, "User already exists; reusing");
    return existing.id;
  }
  if (DRY_RUN) {
    logger.info({ email }, "[dry-run] would create User");
    return "dry-run-user-id";
  }
  const user = await db.user.create({
    data: { email, name, emailVerified: true, role: "user" },
    select: { id: true },
  });
  logger.info({ email, userId: user.id }, "User created");
  return user.id;
}

type Outcome = "created" | "skipped" | "failed";

async function backfillCustomer(
  customer: import("stripe").Stripe.Customer,
): Promise<Outcome> {
  const stripeCustomerId = customer.id;

  if (ONLY && !ONLY.has(stripeCustomerId)) return "skipped";
  if (EXCLUDE?.has(stripeCustomerId)) {
    logger.info({ stripeCustomerId }, "Excluded by --exclude; skipping");
    return "skipped";
  }

  // Idempotency: skip if a Brand already points at this Stripe customer.
  const existingBrand = await db.brand.findFirst({
    where: { stripeCustomerId },
    select: { id: true },
  });
  if (existingBrand) {
    logger.info(
      { stripeCustomerId, brandId: existingBrand.id },
      "Brand already exists for this Stripe customer; skipping",
    );
    return "skipped";
  }

  // The customer email is the brand owner's login identity; without it we cannot
  // create a User, so skip rather than guess.
  const email = customer.email;
  if (!email) {
    logger.warn(
      { stripeCustomerId },
      "Stripe customer has no email; cannot create a brand owner. Skipping",
    );
    return "skipped";
  }
  const name = customer.name?.trim() || email;

  const billingAddress = toBillingAddress(customer.address);
  if (!billingAddress) {
    logger.warn(
      { stripeCustomerId },
      "Stripe customer has no complete address; billingAddress will be null",
    );
  }
  const currency = (
    customer.metadata?.currency ??
    customer.currency ??
    "EUR"
  ).toUpperCase();
  const taxId = await getFirstStripeTaxId(stripeCustomerId);

  if (DRY_RUN) {
    logger.info(
      {
        stripeCustomerId,
        name,
        email,
        currency,
        hasAddress: !!billingAddress,
        taxId: taxId?.value ?? null,
      },
      "[dry-run] would create User + Organization + Member(owner) + Brand",
    );
    return "created";
  }

  const userId = await ensureUser(email, name);

  const slug = await resolveUniqueSlug(
    name,
    async (candidate) =>
      (await db.organization.findUnique({
        where: { slug: candidate },
        select: { id: true },
      })) !== null,
  );

  const now = new Date();
  const organization = await db.organization.create({
    data: { name: clampName(name), slug, createdAt: now },
    select: { id: true },
  });

  await db.member.create({
    data: {
      organizationId: organization.id,
      userId,
      role: "owner",
      createdAt: now,
    },
  });

  const brand = await db.brand.create({
    data: {
      organizationId: organization.id,
      stripeCustomerId,
      billingEmail: email,
      currency,
      taxId: taxId?.value ?? null,
      taxIdType: taxId?.type ?? null,
      ...(billingAddress && { billingAddress }),
    },
    select: { id: true },
  });

  logger.info(
    { stripeCustomerId, organizationId: organization.id, brandId: brand.id },
    "Brand backfilled",
  );
  return "created";
}

async function main() {
  if (DRY_RUN) logger.info("DRY RUN. No writes will be performed");
  if (ONLY) logger.info({ only: [...ONLY] }, "Restricted to --only customers");
  if (EXCLUDE) logger.info({ exclude: [...EXCLUDE] }, "Excluding customers");

  let created = 0;
  let skipped = 0;
  let failed = 0;

  // Auto-paginates across every customer in the account.
  for await (const customer of stripe.customers.list({ limit: 100 })) {
    try {
      const outcome = await backfillCustomer(customer);
      if (outcome === "created") created++;
      else if (outcome === "skipped") skipped++;
      else failed++;
    } catch (error) {
      failed++;
      logger.error(
        { error, stripeCustomerId: customer.id },
        "Failed to backfill customer",
      );
    }
  }

  logger.info({ created, skipped, failed }, "Live brand backfill complete");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error(error);
    process.exit(1);
  });
