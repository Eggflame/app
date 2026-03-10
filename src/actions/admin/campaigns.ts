// Re-export from feature module for backwards compatibility
"use server";

export {
  adminGetCampaignsAction,
  adminGetCampaignAction,
  adminCreateCampaignAction,
  adminUpdateCampaignAction,
  adminDeleteCampaignAction,
} from "@/features/campaigns/admin-actions";
