"use server";

import { headers } from "next/headers";
import { syncBillingToStripe } from "@/features/brands/stripe";
import {
  getOrganizationById,
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/organizations/db";
import { createBrandSchema } from "@/features/organizations/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminCreateBrandAction = adminActionClient
  .inputSchema(createBrandSchema)
  .action(
    async ({
      parsedInput: {
        name,
        slug,
        ownerEmail,
        ownerName,
        billingAddress,
        taxId,
        paymentTerms,
      },
    }) => {
      const existingOrganization = await getOrganizationBySlug(slug);

      if (existingOrganization) {
        throw new ActionError("Organization already exists");
      }

      const result = await auth.api.createUser({
        body: {
          email: ownerEmail,
          name: ownerName,
          role: "user",
        },
        headers: await headers(),
      });

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }

      logger.info(`Creating brand ${name} with owner ${ownerEmail}`);
      const organization = await auth.api.createOrganization({
        body: {
          name,
          slug,
          userId: result.user.id,
          type: "brand",
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      // Save optional billing info and payment terms
      if (billingAddress || paymentTerms) {
        await updateOrganization(organization.id, {
          ...(billingAddress && {
            billingAddress: {
              line1: billingAddress.line1,
              line2: billingAddress.line2 ?? null,
              city: billingAddress.city,
              state: billingAddress.state ?? null,
              postalCode: billingAddress.postalCode,
              country: billingAddress.country,
            },
            taxId: taxId || null,
          }),
          ...(paymentTerms && { paymentTerms }),
        });

        // Sync billing to Stripe customer
        const org = await getOrganizationById(organization.id);
        if (org?.stripeCustomerId) {
          try {
            await syncBillingToStripe(
              org.stripeCustomerId,
              billingAddress,
              taxId,
            );
          } catch (e: unknown) {
            logger.error({ err: e }, "Failed to sync billing to Stripe");
          }
        }
      }

      logger.info(`Brand created with ID ${organization.id}`);

      await auth.api.signInMagicLink({
        body: {
          email: ownerEmail,
          callbackURL: "/set-password",
        },
        headers: await headers(),
      });

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );
