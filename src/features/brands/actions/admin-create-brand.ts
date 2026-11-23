"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/admins/db";
import { createBrand } from "@/features/brands/db";
import { createBrandSchema } from "@/features/brands/schema";
import { createStripeCustomer } from "@/features/brands/stripe";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { resolveUniqueSlug } from "@/lib/slug";

export const adminCreateBrandAction = adminActionClient
  .inputSchema(createBrandSchema)
  .action(
    async ({
      parsedInput: {
        name,
        ownerEmail,
        ownerName,
        billingEmail,
        currency,
        billingAddress,
        taxId,
        taxIdType,
        paymentTerms,
        internalNotes,
      },
    }) => {
      const slug = await resolveUniqueSlug(
        name,
        async (candidate) => (await getOrganizationBySlug(candidate)) !== null,
      );

      let result: Awaited<ReturnType<typeof auth.api.createUser>>;
      try {
        result = await auth.api.createUser({
          body: {
            email: ownerEmail,
            name: ownerName,
            role: "user",
          },
          headers: await headers(),
        });
      } catch (error: unknown) {
        logger.error(
          { err: error, email: ownerEmail },
          "Failed to create user",
        );
        if (isAPIError(error)) {
          const msg = error.message;
          if (msg.includes("already exists") || msg.includes("duplicate")) {
            throw new ActionError("A user with this email already exists");
          }
          throw new ActionError(msg);
        }
        throw new ActionError("Failed to create user");
      }

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }

      logger.info(`Creating brand ${name} for owner ${result.user.id}`);
      const organization = await auth.api.createOrganization({
        body: {
          name,
          slug,
          userId: result.user.id,
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      const trimmedNotes = internalNotes?.trim();
      if (trimmedNotes) {
        await updateOrganization(organization.id, {
          internalNotes: trimmedNotes,
        });
      }

      let stripeCustomerId: string | null = null;
      try {
        const customer = await createStripeCustomer({
          email: billingEmail,
          name,
          billingAddress,
          currency,
        });
        stripeCustomerId = customer.id;
        logger.info(
          `Created stripe customer ${customer.id} for brand ${organization.id}`,
        );
      } catch (e) {
        logger.error(
          { error: e, organizationId: organization.id },
          "Failed to create Stripe customer for brand",
        );
      }

      await createBrand({
        organizationId: organization.id,
        stripeCustomerId,
        currency,
        paymentTerms,
        billingEmail,
        taxId: taxId ?? null,
        taxIdType: taxIdType || null,
        billingAddress: {
          line1: billingAddress.line1,
          line2: billingAddress.line2 ?? null,
          city: billingAddress.city,
          state: billingAddress.state ?? null,
          postalCode: billingAddress.postalCode,
          country: billingAddress.country,
        },
      });

      logger.info(`Brand created with ID ${organization.id}`);

      redirect(`/admin/brands/${organization.id}`);
    },
  );
