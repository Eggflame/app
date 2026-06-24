import { db } from "@/lib/prisma";

/** Idempotent create-if-missing safety net. Returns the number created. */
export const ensureDeliverablesForCampaign = async (campaignId: string) => {
  const missing = await db.campaignLineItem.findMany({
    where: { campaignId, deliverable: { is: null } },
    select: { id: true, description: true },
  });
  if (missing.length === 0) return 0;

  await db.$transaction(
    missing.map((lineItem) =>
      db.deliverable.create({
        data: { lineItemId: lineItem.id, description: lineItem.description },
      }),
    ),
  );
  return missing.length;
};

export const getDeliverableLegalityContext = async (deliverableId: string) => {
  const deliverable = await db.deliverable.findUnique({
    where: { id: deliverableId },
    select: {
      status: true,
      lineItem: {
        select: {
          campaignId: true,
          campaign: { select: { status: true } },
          payouts: { select: { stripeTransferId: true } },
        },
      },
    },
  });
  if (!deliverable) return null;
  return {
    status: deliverable.status,
    campaignId: deliverable.lineItem.campaignId,
    campaignStatus: deliverable.lineItem.campaign.status,
    payoutTransferId:
      deliverable.lineItem.payouts.find((p) => p.stripeTransferId)
        ?.stripeTransferId ?? null,
  };
};

/** Guarded status flips return the rows changed (0 if the guard failed). */
export const approveDeliverable = async (deliverableId: string) => {
  const result = await db.deliverable.updateMany({
    where: { id: deliverableId, status: "pending" },
    data: { status: "approved" },
  });
  return result.count;
};

export const unapproveDeliverable = async (deliverableId: string) => {
  const result = await db.deliverable.updateMany({
    where: { id: deliverableId, status: "approved" },
    data: { status: "pending" },
  });
  return result.count;
};

export const updateDeliverableDescription = async (
  deliverableId: string,
  description: string,
) => {
  const result = await db.deliverable.updateMany({
    where: { id: deliverableId, status: "pending" },
    data: { description },
  });
  return result.count;
};
