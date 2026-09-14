"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import {
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/admins/db";
import { buildChannelUrl } from "@/features/creators/channel-url";
import { createCreator } from "@/features/creators/db";
import { createCreatorSchema } from "@/features/creators/schema";
import { createStripeAccount } from "@/features/creators/stripe";
import { failStep } from "@/lib/action-errors";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { resolveUniqueSlug } from "@/lib/slug";

export const adminCreateCreatorAction = adminActionClient
  .inputSchema(createCreatorSchema)
  .action(
    async ({
      parsedInput: {
        name,
        ownerEmail,
        ownerName,
        country,
        channels,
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
        if (isAPIError(error)) {
          const msg = error.message;
          if (msg.includes("already exists") || msg.includes("duplicate")) {
            throw new ActionError(
              `A user with email "${ownerEmail}" already exists.`,
            );
          }
        }
        failStep("User creation", error, { ownerEmail });
      }

      if (!result.user) {
        failStep("User creation", new Error("empty response"), { ownerEmail });
      }

      let organization: Awaited<ReturnType<typeof auth.api.createOrganization>>;
      try {
        organization = await auth.api.createOrganization({
          body: {
            name,
            slug,
            userId: result.user.id,
          },
        });
      } catch (error) {
        failStep("Organization creation", error, { userId: result.user.id });
      }

      if (!organization) {
        failStep("Organization creation", new Error("empty response"), {
          userId: result.user.id,
        });
      }

      const trimmedNotes = internalNotes?.trim();
      if (trimmedNotes) {
        await updateOrganization(organization.id, {
          internalNotes: trimmedNotes,
        });
      }

      let stripeAccountId: string;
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
      } catch (error) {
        failStep("Stripe account setup", error, {
          organizationId: organization.id,
          country,
        });
      }

      // Channels are nested-created atomically: a Creator without channels is
      // invalid by spec.
      try {
        await createCreator({
          organizationId: organization.id,
          stripeAccountId,
          taxCountry: country,
          channels: {
            create: channels.map((c) => ({
              platform: c.platform,
              handle: c.handle,
              url:
                buildChannelUrl(c.platform, c.handle) ?? (c.url ? c.url : null),
              followerCount:
                typeof c.followerCount === "number" ? c.followerCount : null,
            })),
          },
        });
      } catch (error) {
        failStep("Creator record creation", error, {
          organizationId: organization.id,
        });
      }

      logger.info(`Creator created with ID ${organization.id}`);

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );
