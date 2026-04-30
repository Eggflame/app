"use server";

import { z } from "zod";
import { isBrandCurrencyLocked } from "@/features/brands/db";
import { addressSchema, currencySchema } from "@/features/brands/schema";
import { syncBillingToStripe } from "@/features/brands/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const adminBillingInfoSchema = z.object({
  organizationId: z.string(),
  billingEmail: z.email("Invalid email address"),
  billingAddress: addressSchema,
  taxId: z.string().min(1, "Tax ID is required"),
  currency: currencySchema,
  paymentTerms: z
    .number()
    .int()
    .min(1, "Must be at least 1 day")
    .max(365, "Must be at most 365 days"),
  autoFinalizeInvoices: z.boolean(),
});

export const adminSaveBillingInfoAction = adminActionClient
  .inputSchema(adminBillingInfoSchema)
  .action(async ({ parsedInput }) => {
    const {
      organizationId,
      billingEmail,
      billingAddress,
      taxId,
      currency,
      paymentTerms,
      autoFinalizeInvoices,
    } = parsedInput;

    const brand = await db.brand.findUnique({
      where: { organizationId },
    });
    if (!brand) {
      throw new ActionError("Brand not found");
    }

    // Defence in depth: even if the UI sends a different currency, reject
    // the change once any of the brand's invoices has been finalized.
    const currencyChanged = currency !== brand.currency;
    if (currencyChanged && (await isBrandCurrencyLocked(brand.id))) {
      throw new ActionError(
        "Currency is locked by the first finalized invoice and cannot be changed.",
      );
    }

    try {
      await db.brand.update({
        where: { id: brand.id },
        data: {
          billingEmail,
          billingAddress: {
            line1: billingAddress.line1,
            line2: billingAddress.line2 ?? null,
            city: billingAddress.city,
            state: billingAddress.state ?? null,
            postalCode: billingAddress.postalCode,
            country: billingAddress.country,
          },
          taxId: taxId || null,
          currency,
          paymentTerms,
          autoFinalizeInvoices,
        },
      });

      if (brand.stripeCustomerId) {
        await syncBillingToStripe(
          brand.stripeCustomerId,
          billingAddress,
          taxId,
          billingEmail,
        );
      }

      logger.info(`Admin saved billing info for org ${organizationId}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Admin failed to save billing info");
      throw new ActionError("Failed to save billing information.");
    }
  });
