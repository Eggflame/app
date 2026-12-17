import { z } from "zod";
import type { BrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  chargedLimitMessage,
  lineItemsSubtotalCents,
} from "@/features/campaigns/invoice-totals";
import { platformFeeCents } from "@/features/campaigns/platform-fee";
import {
  MAX_AMOUNT_CENTS,
  type Major,
  sumCents,
  toCents,
  toMajor,
  ZERO_MAJOR,
} from "@/lib/money";
import { NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE } from "@/lib/name-length";
import { webUrlSchema } from "@/lib/web-url";

export const CAMPAIGN_STATUSES = [
  "draft",
  "active",
  "completed",
  "cancelled",
] as const;

export const campaignStatusSchema = z.enum(CAMPAIGN_STATUSES);

const MAX_AMOUNT = toMajor(MAX_AMOUNT_CENTS);
const AT_MOST = `can be at most ${MAX_AMOUNT.toLocaleString("en-US")}`;

export const majorUnits = (schema: z.ZodNumber) =>
  schema as unknown as z.ZodType<Major, Major>;

const amountNumber = z.number().max(MAX_AMOUNT, `Amount ${AT_MOST}`);

export const amountSchema = majorUnits(amountNumber);

const lineAmountSchema = majorUnits(
  amountNumber.min(0.01, "Amount must be at least 0.01"),
);

const platformFeeAmountSchema = majorUnits(
  z.number().min(0, "Fee must be non-negative"),
);

type CampaignAmounts = {
  lineItems?: { amount?: Major }[];
  platformFeeAmount?: Major;
  platformFeePercent?: number | null;
};

function amountsInCents({
  lineItems = [],
  platformFeeAmount = ZERO_MAJOR,
  platformFeePercent,
}: CampaignAmounts) {
  const subtotalCents = lineItemsSubtotalCents(
    lineItems.map((item) => ({
      amountCents: toCents(item.amount ?? ZERO_MAJOR),
    })),
  );
  const feeCents = platformFeeCents({
    subtotalCents,
    platformFeePercent,
    platformFeeAmount: toCents(platformFeeAmount),
  });
  return { subtotalCents, feeCents };
}

function platformFeeLimitMessage(data: CampaignAmounts): string | null {
  return amountsInCents(data).feeCents > MAX_AMOUNT_CENTS
    ? `Platform fee ${AT_MOST}`
    : null;
}

export function amountLimitMessage(
  data: CampaignAmounts,
  brandVatTreatment: BrandVatTreatment,
): string | null {
  const line = (data.lineItems ?? []).findIndex(
    (item) => (item.amount ?? 0) > MAX_AMOUNT,
  );
  if (line !== -1) return `Line ${line + 1} amount ${AT_MOST}`;
  const { subtotalCents, feeCents } = amountsInCents(data);
  return (
    platformFeeLimitMessage(data) ??
    chargedLimitMessage(sumCents(subtotalCents, feeCents), brandVatTreatment)
  );
}

function limitPlatformFee(data: CampaignAmounts, ctx: z.RefinementCtx) {
  const message = platformFeeLimitMessage(data);
  if (message) {
    ctx.addIssue({ code: "custom", path: ["platformFeeAmount"], message });
  }
}

export const createLineItemSchema = z.object({
  description: z.string().optional(),
  amount: lineAmountSchema,
  creatorId: z.string().min(1, "Creator is required"),
});

export const platformFeePercentSchema = z
  .number()
  .min(0, "Percentage must be between 0 and 100")
  .max(100, "Percentage must be between 0 and 100")
  .refine(
    // biome-ignore lint/plugin/no-cents-arithmetic: a fee percentage, not money; the scale checks two decimals (#884)
    (value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6,
    "Use at most two decimals",
  );

export const paymentTermsDaysSchema = z
  .number("Enter a number of days")
  .int("Use whole days")
  .min(0, "Payment terms must be between 0 and 365 days")
  .max(365, "Payment terms must be between 0 and 365 days");

export const campaignDateSchema = z.iso.date("Enter a valid date");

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

export const campaignDestinationSchema = webUrlSchema(
  "Enter a valid destination URL",
);

export const getCampaignsSchema = z.object({
  cursor: z.string().nullable().optional(),
  order: z.literal("asc").or(z.literal("desc")).nullable().optional(),
  sort: z.literal("createdAt").or(z.literal("updatedAt")).nullable().optional(),
  pageSize: z.coerce.number().min(1).max(100).optional(),
  q: z.string().nullable().optional(),
  expand: z.array(z.enum(["brand"])).optional(),
});

export const createCampaignSchema = z
  .object({
    name: z
      .string()
      .min(1, "Name is required")
      .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE),
    brief: z.string().max(50_000).optional(),
    internalNotes: z.string().max(50_000).optional(),
    referenceId: z.string().optional(),
    status: campaignStatusSchema.optional(),
    lineItems: z.array(createLineItemSchema).optional(),
    platformFeeAmount: platformFeeAmountSchema.optional(),
    platformFeePercent: platformFeePercentSchema.nullable().optional(),
    paymentTermsDays: paymentTermsDaysSchema.nullable().optional(),
    targetDate: campaignDateSchema.nullable().optional(),
  })
  .superRefine(limitPlatformFee);

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const updateLineItemSnapshotSchema = z.object({
  id: z.string().optional(),
  description: z.string().optional(),
  amount: lineAmountSchema,
  creatorId: z.string().min(1, "Creator is required"),
});

export const updateCampaignSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE)
      .optional(),
    brief: z.string().max(50_000).nullable().optional(),
    internalNotes: z.string().max(50_000).nullable().optional(),
    referenceId: z.string().nullable().optional(),
    lineItems: z.array(updateLineItemSnapshotSchema).optional(),
    platformFeeAmount: platformFeeAmountSchema.optional(),
    platformFeePercent: platformFeePercentSchema.nullable().optional(),
    paymentTermsDays: paymentTermsDaysSchema.nullable().optional(),
    targetDate: campaignDateSchema.nullable().optional(),
    destinationUrl: campaignDestinationSchema.nullable().optional(),
  })
  .superRefine(limitPlatformFee);

export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;

export const transitionCampaignStatusSchema = z.object({
  campaignId: z.string(),
  newStatus: campaignStatusSchema,
});
