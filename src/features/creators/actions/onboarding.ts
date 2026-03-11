"use server";

import { headers } from "next/headers";
import {
  accountSecuritySchema,
  channelPortfolioSchema,
  creatorIdentitySchema,
} from "@/features/creators/schemas/onboarding";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, authActionClient } from "@/lib/server-actions";
import { stripe } from "@/lib/stripe";

export const setAccountSecurityAction = authActionClient
  .inputSchema(accountSecuritySchema)
  .action(async ({ parsedInput, ctx }) => {
    const { password } = parsedInput;

    try {
      await auth.api.setPassword({
        body: {
          newPassword: password,
        },
        headers: await headers(),
      });
      // Try to mark user onboarding complete, but maybe it's not strictly necessary if org completion matters more. Let's do it anyway.
      await auth.api.updateUser({
        body: { onboardingComplete: true },
        headers: await headers(),
      });
      logger.info(`Password set for user ${ctx.user.email}`);
      return { success: true };
    } catch (error: any) {
      logger.error("Failed to set password during creator onboarding", error);
      throw new ActionError(
        error.message || "Failed to secure your account. Please try again.",
      );
    }
  });

export const updateCreatorIdentityAction = authActionClient
  .inputSchema(creatorIdentitySchema)
  .action(async ({ parsedInput, ctx }) => {
    const { niche, bio, websiteUrl } = parsedInput;
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found.");
    }

    try {
      await auth.api.updateOrganization({
        body: {
          organizationId: session.activeOrganizationId,
          data: {
            metadata: {
              niche,
              bio: bio || "",
              websiteUrl: websiteUrl || "",
            },
          },
        },
        headers: await headers(),
      });
      logger.info(
        `Creator identity updated for org ${session.activeOrganizationId}`,
      );
      return { success: true };
    } catch (error: any) {
      logger.error("Failed to update creator identity", error);
      throw new ActionError("Failed to save your creator profile details.");
    }
  });

export const saveChannelPortfolioAction = authActionClient
  .inputSchema(channelPortfolioSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { accounts } = parsedInput;
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found.");
    }

    try {
      const validChannels = accounts.filter(
        (acc) => acc.platform && (acc.username || acc.profileUrl),
      );

      // Clean existing channels maybe? Or just add. Let's delete existing first so we don't end up with duplicates if they submit multiple times.
      await db.channel.deleteMany({
        where: { organizationId: session.activeOrganizationId },
      });

      if (validChannels.length > 0) {
        await db.channel.createMany({
          data: validChannels.map((acc) => ({
            organizationId: session.activeOrganizationId!,
            platform: acc.platform,
            handle: acc.username || "unknown",
            url: acc.profileUrl || null,
          })),
        });
      }

      logger.info(
        `Channel portfolio saved for org ${session.activeOrganizationId}`,
      );
      return { success: true };
    } catch (error: any) {
      logger.error("Failed to save channel portfolio", error);
      throw new ActionError("Failed to save your channel portfolio.");
    }
  });

export const startPayoutSetupAction = authActionClient.action(
  async ({ ctx }) => {
    const accountLink = await stripe.accountLinks.create({
      account: ctx.organization.stripeAccountId!,
      refresh_url: `${process.env.BETTER_AUTH_URL}/onboarding?step=4`,
      return_url: `${process.env.BETTER_AUTH_URL}/onboarding?step=5`,
      type: "account_onboarding",
    });

    return accountLink.url;
  },
);

export const completeOnboardingAction = authActionClient.action(
  async ({ ctx }) => {
    // Mark the org as onboarding complete
    await auth.api.updateOrganization({
      body: {
        organizationId: ctx.session.activeOrganizationId!,
        data: {
          onboardingComplete: true,
        },
      },
      headers: await headers(),
    });
  },
);
