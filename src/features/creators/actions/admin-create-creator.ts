"use server";

import { headers } from "next/headers";
import { getOrganizationBySlug } from "@/features/admins/db";
import { createCreatorSchema } from "@/features/creators/schema";
import {
  createStripeAccount,
  describeStripeFailure,
  stripeRequestRef,
} from "@/features/creators/stripe";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { resolveUniqueSlug } from "@/lib/slug";

/**
 * Wraps a step in an admin-actionable error. Logs the full detail
 * under `ref` so support can correlate. The admin sees either a
 * mapped, fixable message or "<step> failed. Contact support with
 * reference <ref>." — never raw SDK prose.
 */
function failStep(
  step: string,
  e: unknown,
  context: Record<string, unknown>,
  mapped?: string | null,
): never {
  const ref = stripeRequestRef(e);
  logger.error({ error: e, ref, step, ...context }, `${step} failed`);
  if (mapped) {
    throw new ActionError(`${step} failed: ${mapped}`);
  }
  throw new ActionError(
    `${step} failed. Contact support with reference ${ref}.`,
  );
}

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

      // Step 1: create the Better Auth user.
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
            `A user with email "${ownerEmail}" already exists.`,
          );
        }
        failStep("User creation", error, { ownerEmail });
      }

      if (!result.user) {
        failStep("User creation", new Error("empty response"), { ownerEmail });
      }

      // Step 2: create the Organization.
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

      // Step 3: create the Stripe connected account.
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
        failStep(
          "Stripe account setup",
          error,
          { organizationId: organization.id, country },
          describeStripeFailure(error),
        );
      }

      // Step 4: create the Creator row. Channels are nested-created
      // atomically — a Creator without channels is invalid by spec.
      try {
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
      } catch (error) {
        failStep("Creator record creation", error, {
          organizationId: organization.id,
        });
      }

      logger.info(`Creator created with ID ${organization.id}`);

      // Step 5: send the owner the magic-link sign-in email.
      try {
        await auth.api.signInMagicLink({
          body: {
            email: ownerEmail,
            callbackURL: "/set-password",
          },
          headers: await headers(),
        });
      } catch (error) {
        // Creator + Stripe account already exist by this point. Surface
        // the partial-success state so the admin knows manual recovery
        // (resending the invite) is the remediation, not retrying create.
        const ref = stripeRequestRef(error);
        logger.error(
          { error, ref, step: "Magic link send", ownerEmail },
          "Magic link send failed",
        );
        throw new ActionError(
          `Creator was created, but sending the invite email failed. Resend the invite from the creator page. Reference ${ref}.`,
        );
      }

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );
