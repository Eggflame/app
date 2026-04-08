import { z } from "zod";

export const createInvoiceSchema = z.object({
  campaignId: z.string().min(1, "Campaign is required"),
  amount: z
    .number()
    .positive("Amount must be positive")
    .min(1, "Minimum amount is €1"),
  description: z.string().optional(),
  dueDate: z.coerce.date().optional(),
});

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export const releasePayoutSchema = z.object({
  invoiceId: z.string().min(1, "Invoice ID is required"),
});

export type ReleasePayoutInput = z.infer<typeof releasePayoutSchema>;

export const bulkReleasePayoutsSchema = z.object({
  invoiceIds: z.array(z.string()).min(1),
});

export type BulkReleasePayoutsInput = z.infer<typeof bulkReleasePayoutsSchema>;
