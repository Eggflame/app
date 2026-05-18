"use server";

import { headers } from "next/headers";
import { getOrganizationBySlug } from "@/features/admins/db";
import { createCreatorSchema } from "@/features/creators/schema";
import { createStripeAccount } from "@/features/creators/stripe";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { resolveUniqueSlug } from "@/lib/slug";

export const adminCreateCreatorAction = adminActionClient
  .inputSchema(createCreatorSchema)
  .action(
    async ({
      parsedInput: { name, ownerEmail, ownerName, country, channels },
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
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      let stripeAccountId: string | null = null;
      try {
        const account = await createStripeAccount({
          country,
          email: ownerEmail,
          organizationId: organization.id,
          organizationName: name,
        });
        stripeAccountId = account.id;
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

      // Channels are created atomically with the creator: a Creator row
      // without channels is invalid by spec, so we use a nested create.
      await db.creator.create({
        data: {
          organizationId: organization.id,
          stripeAccountId,
          taxCountry: country,
          channels: {
            create: channels.map((c) => ({
              platform: c.platform,
              handle: c.handle,
              url: c.url ? c.url : null,
              followerCount:
                typeof c.followerCount === "number" ? c.followerCount : null,
            })),
          },
        },
      });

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
