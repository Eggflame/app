import { z } from "zod";

// --- campaign status ---

export const CAMPAIGN_STATUSES = [
  "draft",
  "active",
  "completed",
  "cancelled",
] as const;

export const campaignStatusSchema = z.enum(CAMPAIGN_STATUSES);

// --- line item schemas ---

export const createLineItemSchema = z.object({
  description: z.string().min(1, "Description is required"),
  amount: z.number().min(0.01, "Amount must be at least €0.01"),
  creatorId: z.string().min(1, "Creator is required"),
});

export type CreateLineItemInput = z.infer<typeof createLineItemSchema>;

export const updateLineItemSchema = z.object({
  description: z.string().min(1, "Description is required").optional(),
  amount: z.number().min(0.01, "Amount must be at least €0.01").optional(),
  creatorId: z.string().min(1).optional(),
});

export type UpdateLineItemInput = z.infer<typeof updateLineItemSchema>;

export const updateCampaignFeeSchema = z.object({
  campaignId: z.string(),
  platformFeeAmount: z.number().min(0, "Fee must be non-negative"),
});

export type UpdateCampaignFeeInput = z.infer<typeof updateCampaignFeeSchema>;

// --- campaign schemas ---

export const getCampaignsSchema = z.object({
  cursor: z.string().nullable().optional(),
  order: z.literal("asc").or(z.literal("desc")).nullable().optional(),
  sort: z.literal("createdAt").or(z.literal("updatedAt")).nullable().optional(),
  pageSize: z.coerce.number().min(1).max(100).optional(),
  q: z.string().nullable().optional(),
  expand: z.array(z.enum(["brand"])).optional(),
});

export type CampaignSchemaOptions = z.infer<typeof getCampaignsSchema>;

export const createCampaignSchema = z.object({
  name: z.string().min(1, "Name is required"),
  brief: z.string().optional(),
  referenceId: z.string().optional(),
  status: campaignStatusSchema.optional(),
  lineItems: z.array(createLineItemSchema).optional(),
  // Platform fee amount in major currency units (e.g. dollars, not cents).
  // Persisted as Int cents in the database.
  platformFeeAmount: z.number().min(0, "Fee must be non-negative").optional(),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const updateCampaignSchema = z.object({
  name: z.string().min(1).optional(),
  brief: z.string().nullable().optional(),
  referenceId: z.string().nullable().optional(),
});

export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;

export const transitionCampaignStatusSchema = z.object({
  campaignId: z.string(),
  newStatus: campaignStatusSchema,
});
