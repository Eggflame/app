import {
  DeliverableAlreadyLinkedError,
  getCampaignUnlinkedDeliverables,
  mintTrackedLink,
} from "@/features/deliverables/db";

/**
 * Gives every deliverable of the campaign that has no link one to the campaign
 * destination. Safe to run again: a deliverable linked meanwhile, by a second
 * save or by hand, keeps its link. Returns the number minted.
 */
export const mintMissingCampaignTrackedLinks = async (campaignId: string) => {
  const target = await getCampaignUnlinkedDeliverables(campaignId);
  const destinationUrl = target?.destinationUrl;
  if (!target || !destinationUrl) return 0;

  let minted = 0;
  for (const deliverableId of target.deliverableIds) {
    try {
      await mintTrackedLink(deliverableId, destinationUrl);
      minted += 1;
    } catch (error) {
      if (!(error instanceof DeliverableAlreadyLinkedError)) throw error;
    }
  }
  return minted;
};
