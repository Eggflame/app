"use server";

import { headers } from "next/headers";
import { countryTaxIdMap } from "@/consts";
import { billingInfoSchema } from "@/features/brands/schemas/onboarding";
import { updateOrganization } from "@/features/organizations/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, brandActionClient } from "@/lib/server-actions";
import { stripe } from "@/lib/stripe";

export const saveBillingInfoAction = brandActionClient
  .inputSchema(billingInfoSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { billingAddress, taxId } = parsedInput;
    const { organization } = ctx;

    try {
      await updateOrganization(organization.id, {
        billingAddress: {
          line1: billingAddress.line1,
          line2: billingAddress.line2 ?? null,
          city: billingAddress.city,
          state: billingAddress.state ?? null,
          postalCode: billingAddress.postalCode,
          country: billingAddress.country,
        },
        taxId: taxId || null,
      });

      // Sync billing address and tax ID to Stripe customer
      if (organization.stripeCustomerId) {
        await stripe.customers.update(organization.stripeCustomerId, {
          address: {
            line1: billingAddress.line1,
            line2: billingAddress.line2 || undefined,
            city: billingAddress.city,
            state: billingAddress.state || undefined,
            postal_code: billingAddress.postalCode,
            country: billingAddress.country,
          },
        });

        const taxIdTypes = countryTaxIdMap.get(billingAddress.country);
        if (taxIdTypes?.[0]) {
          await stripe.customers.createTaxId(organization.stripeCustomerId, {
            type: taxIdTypes[0],
            value: taxId,
          });
        }
      }

      logger.info(`Billing info saved for org ${organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to save billing info");
      throw new ActionError("Failed to save billing information.");
    }
  });

export const completeBrandOnboardingAction = brandActionClient.action(
  async ({ ctx }) => {
    try {
      await auth.api.updateOrganization({
        body: {
          organizationId: ctx.organization.id,
          data: {
            onboardingComplete: true,
            approvalStatus: "pending",
          },
        },
        headers: await headers(),
      });

      logger.info(`Brand onboarding completed for org ${ctx.organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to complete brand onboarding");
      throw new ActionError("Failed to complete onboarding.");
    }
  },
);
