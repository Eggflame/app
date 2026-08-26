"use server";

import { z } from "zod";
import { deleteInvoiceById, getInvoiceById } from "@/features/invoices/db";
import { deleteStripeInvoice } from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/webhooks";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const schema = z.object({ invoiceId: z.string().min(1) });

export const adminDeleteInvoiceAction = adminActionClient
  .inputSchema(schema)
  .action(async ({ parsedInput: { invoiceId } }) => {
    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) throw new ActionError("Invoice not found");

    const synced = await syncInvoiceFromStripe(invoice.stripeInvoiceId);
    if (!synced) throw new ActionError("Invoice not found");
    if (synced.stripeInvoiceStatus !== "draft") {
      throw new ActionError("Only draft invoices can be deleted");
    }

    await deleteStripeInvoice(invoice.stripeInvoiceId);
    await deleteInvoiceById(invoiceId);

    logger.info({ invoiceId }, "Invoice deleted by admin");
    return { ok: true };
  });
