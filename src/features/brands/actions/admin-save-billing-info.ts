"use server";

import { z } from "zod";
import {
  getBrandByOrganizationId,
  isBrandCurrencyLocked,
  updateBrand,
} from "@/features/brands/db";
import { isEuTaxCountry } from "@/features/brands/eu-tax";
import { addressSchema, currencySchema } from "@/features/brands/schema";
import { syncBillingToStripe } from "@/features/brands/stripe";
import { failStep } from "@/lib/action-errors";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const adminBillingInfoSchema = z
  .object({
    organizationId: z.string(),
    billingEmail: z.email("Invalid email address"),
    billingAddress: addressSchema,
    taxId: z.string(),
    taxIdType: z.string().optional(),
    currency: currencySchema,
    paymentTerms: z
      .number()
      .int()
      .min(1, "Must be at least 1 day")
      .max(365, "Must be at most 365 days"),
  })
  .superRefine((val, ctx) => {
    if (isEuTaxCountry(val.billingAddress.country) && !val.taxId.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["taxId"],
        message: "Tax ID is required for EU brands",
      });
    }
  });

export const adminSaveBillingInfoAction = adminActionClient
  .inputSchema(adminBillingInfoSchema)
  .action(async ({ parsedInput }) => {
    const {
      organizationId,
      billingEmail,
      billingAddress,
      taxId,
      taxIdType,
      currency,
      paymentTerms,
    } = parsedInput;

    const brand = await getBrandByOrganizationId(organizationId);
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

    // Sync Stripe first so a Stripe failure aborts before the DB write.
    // That keeps the DB and Stripe in sync and gives the admin a single
    // actionable error instead of a "saved locally / sync failed" split.
    const taxIdChanged =
      (taxId || null) !== (brand.taxId || null) ||
      (taxIdType || null) !== (brand.taxIdType || null);

    if (brand.stripeCustomerId) {
      try {
        await syncBillingToStripe(
          brand.stripeCustomerId,
          billingAddress,
          taxId,
          billingEmail,
          taxIdType,
          taxIdChanged,
        );
      } catch (error) {
        failStep("Stripe billing sync", error, {
          organizationId,
          stripeCustomerId: brand.stripeCustomerId,
        });
      }
    }

    try {
      await updateBrand(brand.id, {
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
        taxIdType: taxIdType || null,
        currency,
        paymentTerms,
      });
    } catch (error) {
      failStep("Billing info save", error, { organizationId });
    }

    logger.info(`Admin saved billing info for org ${organizationId}`);
    return { success: true };
  });
