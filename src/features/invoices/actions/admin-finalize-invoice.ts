"use server";

import { z } from "zod";
import {
  getInvoiceById,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import {
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
} from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/webhooks";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

const schema = z.object({ invoiceId: z.string().min(1) });

export const adminFinalizeInvoiceAction = adminActionClient
  .inputSchema(schema)
  .action(async ({ parsedInput: { invoiceId } }) => {
    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) throw new ActionError("Invoice not found");

    const synced = await syncInvoiceFromStripe(invoice.stripeInvoiceId);
    if (!synced) throw new ActionError("Invoice not found");
    if (synced.stripeInvoiceStatus !== "draft") {
      throw new ActionError("Only draft invoices can be finalized");
    }

    const idem = stripeIdempotencyKey("invoice", invoiceId, {
      step: "admin-finalize",
    });
    const fresh = await finalizeAndSendStripeInvoice(
      invoice.stripeInvoiceId,
      idem,
    );
    await updateInvoiceStripeFields(
      invoiceId,
      extractStripeInvoiceFields(fresh),
    );

    logger.info({ invoiceId }, "Invoice finalized by admin");
    return { ok: true };
  });
