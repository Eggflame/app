import { z } from "zod";

export const releasePayoutSchema = z.object({
  invoiceId: z.string().min(1, "Invoice ID is required"),
});

export type ReleasePayoutInput = z.infer<typeof releasePayoutSchema>;

export const bulkReleasePayoutsSchema = z.object({
  invoiceIds: z.array(z.string()).min(1),
});

export type BulkReleasePayoutsInput = z.infer<typeof bulkReleasePayoutsSchema>;

export const releaseSinglePayoutSchema = z.object({
  payoutId: z.string().min(1, "Payout ID is required"),
});

export type ReleaseSinglePayoutInput = z.infer<
  typeof releaseSinglePayoutSchema
>;

export const retrySelfBilledInvoiceSchema = z.object({
  payoutId: z.string().min(1, "Payout ID is required"),
});

export type RetrySelfBilledInvoiceInput = z.infer<
  typeof retrySelfBilledInvoiceSchema
>;
