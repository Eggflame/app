"use server";

import {
  getInvoiceById,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import { updateDraftInvoiceSchema } from "@/features/invoices/schema";
import {
  extractStripeInvoiceFields,
  updateStripeDraftInvoice,
} from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/webhooks";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminUpdateDraftInvoiceAction = adminActionClient
  .inputSchema(updateDraftInvoiceSchema)
  .action(async ({ parsedInput: { invoiceId, description, dueDate } }) => {
    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) throw new ActionError("Invoice not found");

    const synced = await syncInvoiceFromStripe(invoice.stripeInvoiceId);
    if (!synced) throw new ActionError("Invoice not found");
    if (synced.stripeInvoiceStatus !== "draft") {
      throw new ActionError("Only draft invoices can be edited");
    }

    const fresh = await updateStripeDraftInvoice({
      stripeInvoiceId: invoice.stripeInvoiceId,
      description,
      dueDate,
    });
    await updateInvoiceStripeFields(
      invoiceId,
      extractStripeInvoiceFields(fresh),
    );

    logger.info({ invoiceId }, "Draft invoice updated by admin");
    return { ok: true };
  });
