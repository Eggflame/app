"use server";

import { z } from "zod";
import { addressSchema } from "@/features/brands/schemas";
import { syncBillingToStripe } from "@/features/brands/stripe";
import {
  getOrganizationById,
  updateOrganization,
} from "@/features/organizations/db";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const adminBillingInfoSchema = z.object({
  organizationId: z.string(),
  billingAddress: addressSchema,
  taxId: z.string().min(1, "Tax ID is required"),
});

export const adminSaveBillingInfoAction = adminActionClient
  .inputSchema(adminBillingInfoSchema)
  .action(async ({ parsedInput }) => {
    const { organizationId, billingAddress, taxId } = parsedInput;

    const organization = await getOrganizationById(organizationId);
    if (!organization) {
      throw new ActionError("Organization not found");
    }

    try {
      await updateOrganization(organizationId, {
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

      if (organization.stripeCustomerId) {
        await syncBillingToStripe(
          organization.stripeCustomerId,
          billingAddress,
          taxId,
        );
      }

      logger.info(`Admin saved billing info for org ${organizationId}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Admin failed to save billing info");
      throw new ActionError("Failed to save billing information.");
    }
  });
