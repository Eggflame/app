import { z } from "zod";

// --- campaign status ---

export const CAMPAIGN_STATUSES = [
  "draft",
  "active",
  "completed",
] as const;

export const campaignStatusSchema = z.enum(CAMPAIGN_STATUSES);

// --- campaign schemas ---

export const getCampaignsSchema = z.object({
  cursor: z.string().nullable().optional(),
  order: z.literal("asc").or(z.literal("desc")).nullable().optional(),
  sort: z.literal("createdAt").or(z.literal("updatedAt")).nullable().optional(),
  pageSize: z.coerce.number().min(1).max(100).optional(),
  q: z.string().nullable().optional(),
  expand: z.array(z.enum(["brand", "creator", "deliverables"])).optional(),
});

export type CampaignSchemaOptions = z.infer<typeof getCampaignsSchema>;

export const createCampaignSchema = z.object({
  name: z.string().min(1, "Name is required"),
  brief: z.string().optional(),
  budget: z.number().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: campaignStatusSchema.optional(),
  creatorId: z.string().optional(),
  platformFeeRate: z.number().min(0).max(100).optional(),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const updateCampaignSchema = z.object({
  name: z.string().min(1).optional(),
  brief: z.string().nullable().optional(),
  budget: z.number().nullable().optional(),
  startDate: z.coerce.date().nullable().optional(),
  endDate: z.coerce.date().nullable().optional(),
  creatorId: z.string().nullable().optional(),
});

export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;

export const transitionCampaignStatusSchema = z.object({
  campaignId: z.string(),
  newStatus: campaignStatusSchema,
});
