"use server";

import { headers } from "next/headers";
import { brandSignupSchema } from "@/features/brands/schemas";
import { syncBillingToStripe } from "@/features/brands/stripe";
import {
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/organizations/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, actionClient } from "@/lib/safe-action";

export const brandSignupAction = actionClient
  .inputSchema(brandSignupSchema)
  .action(
    async ({
      parsedInput: {
        ownerName,
        email,
        password,
        companyName,
        slug,
        billingAddress,
        taxId,
      },
    }) => {
      const existingOrg = await getOrganizationBySlug(slug);
      if (existingOrg) {
        throw new ActionError("An organization with this slug already exists.");
      }

      // Create the user with password
      const signUpResult = await auth.api.signUpEmail({
        body: {
          email,
          password,
          name: ownerName,
        },
      });

      if (!signUpResult.user) {
        throw new ActionError("Failed to create account.");
      }

      logger.info(`Brand signup: user created ${email}`);

      // Create the organization
      const organization = await auth.api.createOrganization({
        body: {
          name: companyName,
          slug,
          userId: signUpResult.user.id,
          type: "brand",
          onboardingComplete: true,
          approvalStatus: "pending",
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization.");
      }

      logger.info(`Brand signup: org created ${organization.id}`);

      // Save billing address and tax ID
      await updateOrganization(organization.id, {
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

      // Sync billing to Stripe customer (created by afterCreateOrganization hook)
      const updatedOrg = await import("@/features/organizations/db").then((m) =>
        m.getOrganizationById(organization.id),
      );

      if (updatedOrg?.stripeCustomerId) {
        try {
          await syncBillingToStripe(
            updatedOrg.stripeCustomerId,
            billingAddress,
            taxId,
          );
        } catch (e: unknown) {
          logger.error(
            { err: e },
            "Failed to sync billing to Stripe during signup",
          );
        }
      }

      // Sign in the user
      await auth.api.signInEmail({
        body: { email, password },
        headers: await headers(),
      });

      return { success: true };
    },
  );
