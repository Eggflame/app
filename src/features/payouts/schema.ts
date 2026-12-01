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
