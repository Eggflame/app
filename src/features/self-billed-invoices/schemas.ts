import { z } from "zod";

export const retrySelfBilledInvoiceSchema = z.object({
  payoutId: z.string().min(1, "Payout ID is required"),
});
