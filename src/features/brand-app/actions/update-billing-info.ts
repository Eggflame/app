"use server";

import { updateBrand } from "@/features/brands/db";
import { brandBillingInfoSchema } from "@/features/brands/schema";
import { syncBillingToStripe } from "@/features/brands/stripe";
import { failStep } from "@/lib/action-errors";
import { logger } from "@/lib/logger";
import { brandActionClient } from "@/lib/safe-action";

export const brandUpdateBillingInfoAction = brandActionClient
  .inputSchema(brandBillingInfoSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { billingEmail, billingAddress, taxId, taxIdType } = parsedInput;
    const { brand } = ctx;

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
          organizationId: brand.organizationId,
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
