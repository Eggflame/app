import { z } from "zod";

export const releaseSinglePayoutSchema = z.object({
  payoutId: z.string().min(1, "Payout ID is required"),
  allowUnpaidInvoice: z.boolean().optional(),
});

export type ReleaseSinglePayoutInput = z.infer<
  typeof releaseSinglePayoutSchema
>;

export const bulkReleasePayoutIdsSchema = z.object({
  payoutIds: z.array(z.string().min(1)).min(1).max(200),
});

export type BulkReleasePayoutIdsInput = z.infer<
  typeof bulkReleasePayoutIdsSchema
>;

export const linkPayoutTransferSchema = z.object({
  payoutId: z.string().min(1, "Payout ID is required"),
  transferId: z
    .string()
    .trim()
    .regex(/^tr_[A-Za-z0-9]+$/, "Enter a Stripe transfer ID, like tr_123"),
  amountIncludesVat: z.boolean().default(false),
});

export type LinkPayoutTransferInput = z.input<typeof linkPayoutTransferSchema>;
