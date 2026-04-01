import { z } from "zod";

// --- campaign status ---

export const CAMPAIGN_STATUSES = [
  "draft",
  "confirmed",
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

// --- deliverable schemas ---

export const getDeliverablesSchema = z.object({
  cursor: z.string().nullable().optional(),
  order: z.literal("asc").or(z.literal("desc")).nullable().optional(),
  sort: z.literal("createdAt").or(z.literal("updatedAt")).nullable().optional(),
  pageSize: z.coerce.number().min(1).max(100).optional(),
  expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
});

export type DeliverableSchemaOptions = z.infer<typeof getDeliverablesSchema>;

export const createDeliverableSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  status: z.enum(["pending", "submitted", "approved", "paid"]).optional(),
  dueDate: z.coerce.date().optional(),
  amount: z.number().optional(),
  campaignId: z.string().min(1, "Campaign ID is required"),
  channelId: z.string().optional(),
});

export type CreateDeliverableInput = z.infer<typeof createDeliverableSchema>;

export const updateDeliverableSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  status: z.enum(["pending", "submitted", "approved", "paid"]).optional(),
  dueDate: z.coerce.date().nullable().optional(),
  amount: z.number().nullable().optional(),
  campaignId: z.string().optional(),
  channelId: z.string().nullable().optional(),
});

export type UpdateDeliverableInput = z.infer<typeof updateDeliverableSchema>;
