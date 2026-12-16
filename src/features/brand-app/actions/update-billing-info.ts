"use server";

import { updateBrand } from "@/features/brands/db";
import {
  brandBillingInfoSchema,
  normalizeAddress,
} from "@/features/brands/schema";
import { syncBillingToStripe } from "@/features/brands/stripe";
import { failStep } from "@/lib/action-errors";
import { logger } from "@/lib/logger";
import { brandActionClient } from "@/lib/safe-action";

export const brandUpdateBillingInfoAction = brandActionClient
  .inputSchema(brandBillingInfoSchema)
  .action(async ({ parsedInput, ctx }) => {
    const {
      billingEmail,
      billingAddress,
      taxId,
      taxIdType,
      invoiceRecipients,
    } = parsedInput;
    const { brand } = ctx;

    if (brand.stripeCustomerId) {
      try {
        await syncBillingToStripe(
          brand.stripeCustomerId,
          billingAddress,
          taxId,
          billingEmail,
          taxIdType,
        );
      } catch (error) {
        failStep("Stripe billing sync", error, {
          organizationId: brand.organizationId,
          stripeCustomerId: brand.stripeCustomerId,
        });
      }
    }

    try {
      await updateBrand(brand.id, {
        billingEmail,
        billingAddress: normalizeAddress(billingAddress),
        taxId: taxId || null,
        taxIdType: taxIdType || null,
        invoiceRecipients,
      });
    } catch (error) {
      failStep("Billing info save", error, {
        organizationId: brand.organizationId,
      });
    }

    logger.info(
      { organizationId: brand.organizationId },
      "Brand updated billing details",
    );
    return { success: true };
  });
