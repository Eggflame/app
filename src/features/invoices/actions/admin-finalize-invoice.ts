"use server";

import { addDays } from "date-fns";
import { z } from "zod";
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { getBrandPaymentSettings } from "@/features/brands/db";
import {
  getInvoiceById,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import {
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
} from "@/features/invoices/stripe";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

const schema = z.object({ invoiceId: z.string().min(1) });

export const adminFinalizeInvoiceAction = adminActionClient
  .inputSchema(schema)
  .action(async ({ parsedInput: { invoiceId } }) => {
    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) throw new ActionError("Invoice not found");
    if (invoice.stripeInvoiceStatus !== "draft") {
      throw new ActionError("Only draft invoices can be finalized");
    }

    const brand = await getBrandPaymentSettings(invoice.brandId);
    const dueDate = addDays(
      new Date(),
      brand?.paymentTerms ?? DEFAULT_PAYMENT_TERMS_DAYS,
    );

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
