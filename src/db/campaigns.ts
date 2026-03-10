// Re-export from feature module for backwards compatibility
import { campaignService } from "@/features/campaigns/service";
import { campaignRepository } from "@/features/campaigns/repository";

export const getCampaigns = campaignRepository.findAll;
export const getCampaignsByOrganization = campaignService.list;
export const getCampaignById = campaignService.getById;
export const createCampaign = campaignService.create;
export const updateCampaign = campaignService.update;
export const deleteCampaign = campaignService.delete;
