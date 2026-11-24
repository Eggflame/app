import { z } from "zod";

export const CAMPAIGN_STATUSES = [
  "draft",
  "active",
  "completed",
  "cancelled",
] as const;

export const campaignStatusSchema = z.enum(CAMPAIGN_STATUSES);

export const createLineItemSchema = z.object({
  description: z.string().optional(),
  amount: z.number().min(0.01, "Amount must be at least 0.01"),
  creatorId: z.string().min(1, "Creator is required"),
});

export type CreateLineItemInput = z.infer<typeof createLineItemSchema>;

export const platformFeePercentSchema = z
  .number()
  .min(0, "Percentage must be between 0 and 100")
  .max(100, "Percentage must be between 0 and 100")
  .refine(
    (value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6,
    "Use at most two decimals",
  );

export const paymentTermsDaysSchema = z
  .number("Enter a number of days")
  .int("Use whole days")
  .min(0, "Payment terms must be between 0 and 365 days")
  .max(365, "Payment terms must be between 0 and 365 days");

export const campaignDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");

export const CAMPAIGN_PERIOD_ORDER_MESSAGE =
  "End date must be on or after the start date";

export function refineCampaignPeriod(
  value: { startDate?: string | null; endDate?: string | null },
  ctx: z.RefinementCtx,
) {
  if (value.startDate && value.endDate && value.endDate < value.startDate) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: CAMPAIGN_PERIOD_ORDER_MESSAGE,
    });
  }
}

export function parseCampaignDate(
  value: string | null | undefined,
): Date | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00.000Z`);
}

export function formatCampaignDateInput(
  value: Date | null | undefined,
): string {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}

export const getCampaignsSchema = z.object({
  cursor: z.string().nullable().optional(),
  order: z.literal("asc").or(z.literal("desc")).nullable().optional(),
  sort: z.literal("createdAt").or(z.literal("updatedAt")).nullable().optional(),
  pageSize: z.coerce.number().min(1).max(100).optional(),
  q: z.string().nullable().optional(),
  expand: z.array(z.enum(["brand"])).optional(),
});

export type CampaignSchemaOptions = z.infer<typeof getCampaignsSchema>;

export const createCampaignFieldsSchema = z.object({
  name: z.string().min(1, "Name is required"),
  brief: z.string().max(50_000).optional(),
  internalNotes: z.string().max(50_000).optional(),
  referenceId: z.string().optional(),
  status: campaignStatusSchema.optional(),
  lineItems: z.array(createLineItemSchema).optional(),
  // Platform fee amount in major currency units (e.g. dollars, not cents).
  // Persisted as Int cents in the database.
  platformFeeAmount: z.number().min(0, "Fee must be non-negative").optional(),
  platformFeePercent: platformFeePercentSchema.nullable().optional(),
  paymentTermsDays: paymentTermsDaysSchema.nullable().optional(),
  startDate: campaignDateSchema.nullable().optional(),
  endDate: campaignDateSchema.nullable().optional(),
});

export const createCampaignSchema =
  createCampaignFieldsSchema.superRefine(refineCampaignPeriod);

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const updateLineItemSnapshotSchema = z.object({
  // Present when updating an existing row; absent when inserting a new one.
  id: z.string().optional(),
  description: z.string().optional(),
  amount: z.number().min(0.01, "Amount must be at least 0.01"),
  creatorId: z.string().min(1, "Creator is required"),
});

export type UpdateLineItemSnapshotInput = z.infer<
  typeof updateLineItemSnapshotSchema
>;

export const updateCampaignFieldsSchema = z.object({
  name: z.string().min(1).optional(),
  brief: z.string().max(50_000).nullable().optional(),
  internalNotes: z.string().max(50_000).nullable().optional(),
  referenceId: z.string().nullable().optional(),
  // When provided, the line items array replaces the campaign's current set
  // (insert by missing id, update by id, delete rows whose ids dropped out).
  lineItems: z.array(updateLineItemSnapshotSchema).optional(),
  platformFeeAmount: z.number().min(0, "Fee must be non-negative").optional(),
  platformFeePercent: platformFeePercentSchema.nullable().optional(),
  paymentTermsDays: paymentTermsDaysSchema.nullable().optional(),
  startDate: campaignDateSchema.nullable().optional(),
  endDate: campaignDateSchema.nullable().optional(),
});

export const updateCampaignSchema =
  updateCampaignFieldsSchema.superRefine(refineCampaignPeriod);

export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;

export const transitionCampaignStatusSchema = z.object({
  campaignId: z.string(),
  newStatus: campaignStatusSchema,
});
