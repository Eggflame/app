/**
 * Backfill thin Deliverables for line items created before the Deliverable model.
 *
 * Creates exactly one Deliverable per CampaignLineItem that lacks one, with the
 * description copied from the line item and the status keyed by campaign state
 * (completed → approved; draft/active/cancelled → pending). Line items that
 * already have a deliverable are skipped, so the script is idempotent and safe to
 * re-run. It performs NO Stripe writes and releases NO payouts — active campaigns
 * are backfilled as `pending` so nothing auto-releases on deploy.
 *
 * Usage:
 *   pnpm script:backfill-deliverables --dry-run   # review what would be created
 *   pnpm script:backfill-deliverables             # create the missing deliverables
 */

import "dotenv/config";
import { backfillDeliverableStatus } from "@/features/deliverables/status";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const DRY_RUN = process.argv.includes("--dry-run");

type LineItemRow = {
  id: string;
  description: string;
  campaign: { status: string };
  deliverable: { id: string } | null;
};

type Outcome = "created" | "skipped" | "failed";

async function backfillLineItem(lineItem: LineItemRow): Promise<Outcome> {
  if (lineItem.deliverable) {
    logger.info(
      { lineItemId: lineItem.id, deliverableId: lineItem.deliverable.id },
      "Line item already has a deliverable; skipping",
    );
    return "skipped";
  }

  const status = backfillDeliverableStatus(lineItem.campaign.status);

  if (DRY_RUN) {
    logger.info(
      {
        lineItemId: lineItem.id,
        campaignStatus: lineItem.campaign.status,
        status,
      },
      "[dry-run] would create Deliverable",
    );
    return "created";
  }

  const deliverable = await db.deliverable.create({
    data: {
      lineItemId: lineItem.id,
      description: lineItem.description,
      status,
    },
    select: { id: true },
  });

  logger.info(
    { lineItemId: lineItem.id, deliverableId: deliverable.id, status },
    "Deliverable backfilled",
  );
  return "created";
}

async function main() {
  if (DRY_RUN) logger.info("DRY RUN. No writes will be performed");

  const lineItems = await db.campaignLineItem.findMany({
    select: {
      id: true,
      description: true,
      campaign: { select: { status: true } },
      deliverable: { select: { id: true } },
    },
  });

  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const lineItem of lineItems) {
    try {
      const outcome = await backfillLineItem(lineItem);
      if (outcome === "created") created++;
      else if (outcome === "skipped") skipped++;
      else failed++;
    } catch (error) {
      failed++;
      logger.error(
        { error, lineItemId: lineItem.id },
        "Failed to backfill deliverable",
      );
    }
  }

  logger.info({ created, skipped, failed }, "Deliverable backfill complete");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error(error);
    process.exit(1);
  });
