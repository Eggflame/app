import { updateOrganization } from "@/features/organizations/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

async function createCreatorFromStripe(
  stripeAccountId: string,
  dryRun: boolean,
) {
  logger.info(`Fetching Stripe account ${stripeAccountId}...`);
  const account = await stripe.v2.core.accounts.retrieve(stripeAccountId);

  const individual = account.identity?.individual;
  const individualName =
    individual?.given_name && individual?.surname
      ? `${individual.given_name} ${individual.surname}`
      : null;

  const displayName = account.display_name || individualName || account.id;
  const contactEmail = account.contact_email || individual?.email;
  const ownerName = individualName || displayName;

  if (!contactEmail) {
    throw new Error(
      `Stripe account ${stripeAccountId} has no contact_email or individual email`,
    );
  }

  const slug = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");

  const details = {
    displayName,
    contactEmail,
    ownerName,
    slug,
    country: account.identity?.country,
    entityType: account.identity?.entity_type,
    requirements: account.requirements?.entries?.length ?? 0,
    appliedConfigs: account.applied_configurations,
  };

  logger.info(details, "Stripe account details");

  if (dryRun) {
    logger.info("[DRY RUN] Would create:");
    logger.info(`  User: ${ownerName} <${contactEmail}>`);
    logger.info(`  Creator org: "${displayName}" (slug: ${slug})`);
    logger.info(`  Linked Stripe account: ${stripeAccountId}`);
    return { dryRun: true };
  }

  // Create user
  const { user } = await auth.api.createUser({
    body: {
      email: contactEmail,
      name: ownerName,
      role: "user",
    },
  });

  logger.info(`Created user ${user.id} (${contactEmail})`);

  // Create organization — the afterCreateOrganization hook will try to create
  // a new Stripe account, but we'll overwrite it with the existing one
  const organization = await auth.api.createOrganization({
    body: {
      name: displayName,
      slug,
      userId: user.id,
      type: "creator",
    },
  });

  if (!organization) {
    throw new Error("Failed to create organization");
  }

  // Overwrite with the existing Stripe account ID
  await updateOrganization(organization.id, {
    stripeAccountId: stripeAccountId,
  });

  logger.info(
    `Created creator "${displayName}" (org: ${organization.id}) linked to Stripe account ${stripeAccountId}`,
  );

  return { userId: user.id, organizationId: organization.id };
}

// --- CLI ---
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const accountIds = args.filter((a) => !a.startsWith("--"));

if (accountIds.length === 0) {
  console.error(
    "Usage: pnpm script:create-creator-from-stripe [--dry-run] <stripe_account_id> [stripe_account_id...]",
  );
  process.exit(1);
}

(async () => {
  if (dryRun) {
    logger.info("=== DRY RUN MODE — no changes will be made ===");
  }

  for (const accountId of accountIds) {
    try {
      const result = await createCreatorFromStripe(accountId, dryRun);
      logger.info(result, `Done: ${accountId}`);
    } catch (error) {
      logger.error(
        { err: error, accountId },
        "Failed to create creator from Stripe account",
      );
    }
  }
})();
