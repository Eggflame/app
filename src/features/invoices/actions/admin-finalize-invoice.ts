"use server";

import { z } from "zod";
import { getBrandPaymentSettings } from "@/features/brands/db";
import {
  getInvoiceById,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import { dueDateForBrand } from "@/features/invoices/payment-terms";
import {
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
} from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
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
      throw new ActionError("Invoice is already finalized");
    }

    const brand = await getBrandPaymentSettings(invoice.brandId);
    const dueDate = dueDateForBrand(brand);

    const idem = stripeIdempotencyKey("invoice", invoiceId, {
      step: "admin-finalize",
    });
    const fresh = await finalizeAndSendStripeInvoice(
      invoice.stripeInvoiceId,
      dueDate,
      idem,
    );
    await updateInvoiceStripeFields(
      invoiceId,
      extractStripeInvoiceFields(fresh),
    );

    logger.info({ invoiceId }, "Invoice finalized by admin");
    return { ok: true };
  });
