"use server";

import { headers } from "next/headers";
import { createStripeAccount } from "@/features/creators/stripe";
import {
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/organizations/db";
import { createCreatorSchema } from "@/features/organizations/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminCreateCreatorAction = adminActionClient
  .inputSchema(createCreatorSchema)
  .action(
    async ({
      parsedInput: { name, slug, ownerEmail, ownerName, platformMetadata },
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

      logger.info(`Creating creator ${name} with owner ${ownerEmail}`);
      const organization = await auth.api.createOrganization({
        body: {
          name,
          slug,
          userId: result.user.id,
          type: "creator",
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      // Ensure Stripe account exists (hook may fail if called without session context)
      if (!organization.stripeAccountId) {
        try {
          const account = await createStripeAccount({
            email: ownerEmail,
            organizationId: organization.id,
            organizationName: name,
          });
          await updateOrganization(organization.id, {
            stripeAccountId: account.id,
          });
          logger.info(
            `Created Stripe account ${account.id} for creator ${organization.id}`,
          );
        } catch (e) {
          logger.error(
            { error: e, organizationId: organization.id },
            "Failed to create Stripe account for creator",
          );
          throw new ActionError(
            "Creator was created but Stripe account setup failed. Please try again or contact support.",
          );
        }
      }

      if (platformMetadata && platformMetadata.length > 0) {
        await updateOrganization(organization.id, {
          platformMetadata: platformMetadata,
        });
      }

      logger.info(`Creator created with ID ${organization.id}`);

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
