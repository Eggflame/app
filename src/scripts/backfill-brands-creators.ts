"use server";

/**
 * Reads the legacy `type` field (and other brand/creator-specific fields) off
 * each Organization document in MongoDB and creates a matching Brand or
 * Creator row. Then rewrites Campaign.brandId and CampaignLineItem.creatorId
 * from pointing at Organization.id to the newly-created Brand.id / Creator.id.
 *
 * Idempotent: re-running skips organizations that already have a Brand/Creator.
 *
 * Run with: `pnpm script:backfill-brands-creators` (add to package.json).
 * Pass `--dry-run` to preview changes without writing anything.
 */

import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const DRY_RUN = process.argv.includes("--dry-run");

type LegacyOrgDoc = {
  _id: { $oid: string };
  type?: "brand" | "creator";
  stripeCustomerId?: string | null;
  stripeAccountId?: string | null;
  billingAddress?: unknown;
  taxId?: string | null;
  paymentTerms?: number | null;
  autoFinalizeInvoices?: boolean | null;
  payoutMode?: string | null;
  stripeVerified?: boolean | null;
  platformMetadata?: unknown;
};

async function readLegacyOrganizations(): Promise<LegacyOrgDoc[]> {
  const result = (await db.$runCommandRaw({
    find: "organization",
    filter: {},
  })) as { cursor?: { firstBatch?: LegacyOrgDoc[] } };

  return result.cursor?.firstBatch ?? [];
}

function toObjectId(id: string) {
  return { $oid: id };
}

async function backfill() {
  if (DRY_RUN) {
    logger.info("DRY RUN — no writes will be performed");
  }
  const legacyOrgs = await readLegacyOrganizations();
  logger.info({ count: legacyOrgs.length }, "Organizations found");

  const existingBrands = new Set(
    (await db.brand.findMany({ select: { organizationId: true } })).map(
      (b) => b.organizationId,
    ),
  );
  const existingCreators = new Set(
    (await db.creator.findMany({ select: { organizationId: true } })).map(
      (c) => c.organizationId,
    ),
  );

  let brandsCreated = 0;
  let creatorsCreated = 0;
  let skipped = 0;

  const orgIdToBrandId = new Map<string, string>();
  const orgIdToCreatorId = new Map<string, string>();

  for (const org of legacyOrgs) {
    const orgId = org._id.$oid;
    const type = org.type;

    if (!type) {
      logger.warn({ orgId }, "Organization has no `type` field; skipping");
      skipped++;
      continue;
    }

    if (type === "brand") {
      if (existingBrands.has(orgId)) {
        const existing = await db.brand.findUnique({
          where: { organizationId: orgId },
          select: { id: true },
        });
        if (existing) orgIdToBrandId.set(orgId, existing.id);
        // fall through to legacy-field cleanup below
      } else if (DRY_RUN) {
        logger.info({ orgId }, "[dry-run] would create Brand");
        brandsCreated++;
      } else {
        const brand = await db.brand.create({
          data: {
            organizationId: orgId,
            stripeCustomerId: org.stripeCustomerId ?? null,
            taxId: org.taxId ?? null,
            paymentTerms: org.paymentTerms ?? null,
            autoFinalizeInvoices: org.autoFinalizeInvoices ?? false,
            billingAddress:
              org.billingAddress && typeof org.billingAddress === "object"
                ? (org.billingAddress as Record<string, unknown>)
                : undefined,
            platformMetadata: org.platformMetadata as never,
          },
        });
        orgIdToBrandId.set(orgId, brand.id);
        brandsCreated++;
        logger.info({ orgId, brandId: brand.id }, "Brand created");
      }
    } else if (type === "creator") {
      if (existingCreators.has(orgId)) {
        const existing = await db.creator.findUnique({
          where: { organizationId: orgId },
          select: { id: true },
        });
        if (existing) orgIdToCreatorId.set(orgId, existing.id);
        // fall through to legacy-field cleanup below
      } else if (DRY_RUN) {
        logger.info({ orgId }, "[dry-run] would create Creator");
        creatorsCreated++;
      } else {
        const creator = await db.creator.create({
          data: {
            organizationId: orgId,
            stripeAccountId: org.stripeAccountId ?? null,
            stripeVerified: org.stripeVerified ?? false,
            payoutMode: org.payoutMode ?? "manual",
            platformMetadata: org.platformMetadata as never,
          },
        });
        orgIdToCreatorId.set(orgId, creator.id);
        creatorsCreated++;
        logger.info({ orgId, creatorId: creator.id }, "Creator created");
      }
    } else {
      logger.warn({ orgId, type }, "Unknown organization type; skipping");
      skipped++;
      continue;
    }

    // Strip legacy fields off the Organization doc now that they live on Brand/Creator.
    if (DRY_RUN) {
      logger.info(
        { orgId },
        "[dry-run] would strip legacy fields off Organization",
      );
    } else {
      await db.$runCommandRaw({
        update: "organization",
        updates: [
          {
            q: { _id: toObjectId(orgId) },
            u: {
              $unset: {
                type: "",
                stripeCustomerId: "",
                stripeAccountId: "",
                billingAddress: "",
                taxId: "",
                paymentTerms: "",
                autoFinalizeInvoices: "",
                payoutMode: "",
                stripeVerified: "",
                platformMetadata: "",
              },
            },
          },
        ],
      });
      logger.info({ orgId }, "Legacy fields stripped");
    }
  }

  logger.info(
    { brandsCreated, creatorsCreated, skipped },
    "Brand/Creator backfill complete",
  );

  // Rewrite Campaign.brandId: if a campaign points at an orgId that now has a
  // Brand, repoint it to that Brand.id.
  const campaigns = (await db.$runCommandRaw({
    find: "campaign",
    filter: {},
    projection: { _id: 1, brandId: 1 },
  })) as {
    cursor?: {
      firstBatch?: Array<{ _id: { $oid: string }; brandId?: unknown }>;
    };
  };

  let campaignsRepointed = 0;
  for (const c of campaigns.cursor?.firstBatch ?? []) {
    const currentBrandId =
      typeof c.brandId === "object" &&
      c.brandId !== null &&
      "$oid" in (c.brandId as Record<string, unknown>)
        ? ((c.brandId as { $oid: string }).$oid as string)
        : typeof c.brandId === "string"
          ? c.brandId
          : null;

    if (!currentBrandId) continue;

    const newBrandId = orgIdToBrandId.get(currentBrandId);
    if (!newBrandId || newBrandId === currentBrandId) continue;

    if (DRY_RUN) {
      logger.info(
        { campaignId: c._id.$oid, from: currentBrandId, to: newBrandId },
        "[dry-run] would repoint campaign.brandId",
      );
      campaignsRepointed++;
      continue;
    }

    await db.$runCommandRaw({
      update: "campaign",
      updates: [
        {
          q: { _id: toObjectId(c._id.$oid) },
          u: { $set: { brandId: toObjectId(newBrandId) } },
        },
      ],
    });
    campaignsRepointed++;
  }
  logger.info({ campaignsRepointed }, "Campaigns repointed");

  // Rewrite CampaignLineItem.creatorId similarly.
  const lineItems = (await db.$runCommandRaw({
    find: "campaign_line_item",
    filter: {},
    projection: { _id: 1, creatorId: 1 },
  })) as {
    cursor?: {
      firstBatch?: Array<{ _id: { $oid: string }; creatorId?: unknown }>;
    };
  };

  let lineItemsRepointed = 0;
  for (const li of lineItems.cursor?.firstBatch ?? []) {
    const currentCreatorId =
      typeof li.creatorId === "object" &&
      li.creatorId !== null &&
      "$oid" in (li.creatorId as Record<string, unknown>)
        ? ((li.creatorId as { $oid: string }).$oid as string)
        : typeof li.creatorId === "string"
          ? li.creatorId
          : null;

    if (!currentCreatorId) continue;

    const newCreatorId = orgIdToCreatorId.get(currentCreatorId);
    if (!newCreatorId || newCreatorId === currentCreatorId) continue;

    if (DRY_RUN) {
      logger.info(
        { lineItemId: li._id.$oid, from: currentCreatorId, to: newCreatorId },
        "[dry-run] would repoint lineItem.creatorId",
      );
      lineItemsRepointed++;
      continue;
    }

    await db.$runCommandRaw({
      update: "campaign_line_item",
      updates: [
        {
          q: { _id: toObjectId(li._id.$oid) },
          u: { $set: { creatorId: toObjectId(newCreatorId) } },
        },
      ],
    });
    lineItemsRepointed++;
  }
  logger.info({ lineItemsRepointed }, "Line items repointed");
}

(async () => {
  try {
    await backfill();
    process.exit(0);
  } catch (error) {
    logger.error(error);
    process.exit(1);
  }
})();
