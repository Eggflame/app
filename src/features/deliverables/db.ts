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
