"use server";

import { headers } from "next/headers";
import { getOrganizationBySlug } from "@/features/admins/db";
import { createBrandSchema } from "@/features/brands/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { stripe } from "@/lib/stripe";

export const adminCreateBrandAction = adminActionClient
  .inputSchema(createBrandSchema)
  .action(
    async ({
      parsedInput: {
        name,
        slug,
        ownerEmail,
        ownerName,
        billingEmail,
        billingAddress,
        taxId,
        paymentTerms,
      },
    }) => {
      const existingOrganization = await getOrganizationBySlug(slug);

      if (existingOrganization) {
        throw new ActionError("Organization already exists");
      }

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
        const msg =
          error instanceof Error ? error.message : "Failed to create user";
        if (msg.includes("already exists") || msg.includes("duplicate")) {
          throw new ActionError(
            `A user with email "${ownerEmail}" already exists`,
          );
        }
        throw new ActionError(msg);
      }

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }

      logger.info(`Creating brand ${name} with owner ${ownerEmail}`);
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

      const brandCurrency = "EUR";

      let stripeCustomerId: string | null = null;
      try {
        // Stripe's Customer.currency is a read-only field that locks when the
        // first invoice is finalized. We can't set it directly on customer.create,
        // but we record the negotiated currency in metadata so it round-trips and
        // is visible in the Stripe dashboard. The actual lock happens in Stripe
        // when an invoice in this currency is finalized.
        const customer = await stripe.customers.create({
          email: billingEmail ?? ownerEmail,
          name,
          metadata: { eggflame_currency: brandCurrency },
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

      await db.brand.create({
        data: {
          organizationId: organization.id,
          stripeCustomerId,
          currency: brandCurrency,
          paymentTerms,
          billingEmail: billingEmail ?? null,
          taxId: taxId ?? null,
          billingAddress: billingAddress
            ? {
                line1: billingAddress.line1,
                line2: billingAddress.line2 ?? null,
                city: billingAddress.city,
                state: billingAddress.state ?? null,
                postalCode: billingAddress.postalCode,
                country: billingAddress.country,
              }
            : undefined,
        },
      });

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
