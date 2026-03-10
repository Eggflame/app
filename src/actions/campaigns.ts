// Re-export from feature module for backwards compatibility
"use server";

export {
  getCampaignsAction,
  getCampaignAction,
  createCampaignAction,
  updateCampaignAction,
  deleteCampaignAction,
} from "@/features/campaigns/actions";
