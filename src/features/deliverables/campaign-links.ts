import {
  DeliverableAlreadyLinkedError,
  getCampaignUnlinkedDeliverables,
  mintTrackedLink,
} from "@/features/deliverables/db";

/**
 * Mints a link to the destination for each deliverable. A deliverable that has
 * a link by the time its mint runs keeps it. Returns the number minted.
 */
export const mintTrackedLinksTo = async (
  deliverableIds: string[],
  destinationUrl: string,
) => {
  let minted = 0;
  for (const deliverableId of deliverableIds) {
    try {
      await mintTrackedLink(deliverableId, destinationUrl);
      minted += 1;
    } catch (error) {
      if (!(error instanceof DeliverableAlreadyLinkedError)) throw error;
    }
  }
  return minted;
};

/**
 * Gives every deliverable of the campaign that has no link one to the campaign
 * destination. Safe to run again. Returns the number minted.
 */
export const mintMissingCampaignTrackedLinks = async (campaignId: string) => {
  const target = await getCampaignUnlinkedDeliverables(campaignId);
  if (!target?.destinationUrl) return 0;
  return await mintTrackedLinksTo(target.deliverableIds, target.destinationUrl);
};
