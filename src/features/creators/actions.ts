"use server";

import { headers } from "next/headers";
import {
  accountSecuritySchema,
  channelPortfolioSchema,
  creatorIdentitySchema,
} from "@/features/creators/schema";
import {
  createStripeAccount,
  getStripeAccountStatus,
} from "@/features/creators/stripe";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, creatorActionClient } from "@/lib/server-actions";
import { stripe } from "@/lib/stripe";

// --- onboarding actions ---

export const setAccountSecurityAction = creatorActionClient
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
      logger.info(`Password set for user ${ctx.user.email}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error(
        { err: error },
        "Failed to set password during creator onboarding",
      );
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Failed to secure your account. Please try again.",
      );
    }
  });

export const updateCreatorIdentityAction = creatorActionClient
  .inputSchema(creatorIdentitySchema)
  .action(async ({ parsedInput, ctx }) => {
    const { niche, bio, websiteUrl } = parsedInput;
    const { organization } = ctx;

    try {
      await auth.api.updateOrganization({
        body: {
          organizationId: organization.id,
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
      logger.info(`Creator identity updated for org ${organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to update creator identity");
      throw new ActionError("Failed to save your creator profile details.");
    }
  });

export const saveChannelPortfolioAction = creatorActionClient
  .inputSchema(channelPortfolioSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { accounts } = parsedInput;
    const { organization } = ctx;

    try {
      const validChannels = accounts.filter(
        (acc) => acc.platform && (acc.username || acc.profileUrl),
      );

      // Clean existing channels maybe? Or just add. Let's delete existing first so we don't end up with duplicates if they submit multiple times.
      await db.channel.deleteMany({
        where: { organizationId: organization.id },
      });

      if (validChannels.length > 0) {
        await db.channel.createMany({
          data: validChannels.map((acc) => ({
            organizationId: ctx.organization.id,
            platform: acc.platform,
            handle: acc.username || null,
            url: acc.profileUrl || null,
          })),
        });
      }

      logger.info(`Channel portfolio saved for org ${organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to save channel portfolio");
      throw new ActionError("Failed to save your channel portfolio.");
    }
  });

export const startPayoutSetupAction = creatorActionClient.action(
  async ({ ctx }) => {
    let stripeAccountId = ctx.organization.stripeAccountId;
    if (!stripeAccountId) {
      const account = await createStripeAccount({
        email: ctx.user.email,
        organizationId: ctx.organization.id,
        organizationName: ctx.organization.name,
      });

      stripeAccountId = account.id;

      await auth.api.updateOrganization({
        body: {
          organizationId: ctx.organization.id,
          data: {
            stripeAccountId,
          },
        },
        headers: await headers(),
      });
    }

    if (!stripeAccountId) {
      throw new ActionError("Failed to create Stripe account.");
    }

    const stripeAccountStatus = await getStripeAccountStatus(stripeAccountId);

    if (stripeAccountStatus.isDetailsSubmitted) {
      throw new ActionError("Stripe account details already submitted.");
    }

    const accountLink = await stripe.v2.core.accountLinks.create({
      account: stripeAccountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          configurations: ["recipient"],
          refresh_url: `${process.env.BETTER_AUTH_URL}/onboarding`,
          return_url: `${process.env.BETTER_AUTH_URL}/onboarding`,
        },
      },
    });

    return accountLink.url;
  },
);

export const completeOnboardingAction = creatorActionClient.action(
  async ({ ctx }) => {
    if (!ctx.organization.stripeAccountId) {
      throw new ActionError("No Stripe account found.");
    }

    const stripeAccountStatus = await getStripeAccountStatus(
      ctx.organization.stripeAccountId,
    );

    if (!stripeAccountStatus.isDetailsSubmitted) {
      throw new ActionError("Stripe account details not submitted.");
    }

    // Mark the org as onboarding complete
    await auth.api.updateOrganization({
      body: {
        organizationId: ctx.organization.id,
        data: {
          onboardingComplete: true,
        },
      },
      headers: await headers(),
    });

    return { success: true };
  },
);
