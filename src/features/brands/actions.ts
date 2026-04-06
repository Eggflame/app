"use server";

import { headers } from "next/headers";
import { countryTaxIdMap } from "@/consts";
import { billingInfoSchema, brandSignupSchema } from "@/features/brands/schema";
import {
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/organizations/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import {
  ActionError,
  actionClient,
  brandActionClient,
} from "@/lib/server-actions";
import { stripe } from "@/lib/stripe";

// --- signup actions ---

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
          await stripe.customers.update(updatedOrg.stripeCustomerId, {
            address: {
              line1: billingAddress.line1,
              line2: billingAddress.line2 || undefined,
              city: billingAddress.city,
              state: billingAddress.state || undefined,
              postal_code: billingAddress.postalCode,
              country: billingAddress.country,
            },
          });

          const taxIdTypes = countryTaxIdMap.get(billingAddress.country);
          if (taxIdTypes?.[0] && taxId) {
            await stripe.customers.createTaxId(updatedOrg.stripeCustomerId, {
              type: taxIdTypes[0],
              value: taxId,
            });
          }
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

// --- onboarding actions ---

export const saveBillingInfoAction = brandActionClient
  .inputSchema(billingInfoSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { billingAddress, taxId } = parsedInput;
    const { organization } = ctx;

    try {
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

      // Sync billing address and tax ID to Stripe customer
      if (organization.stripeCustomerId) {
        await stripe.customers.update(organization.stripeCustomerId, {
          address: {
            line1: billingAddress.line1,
            line2: billingAddress.line2 || undefined,
            city: billingAddress.city,
            state: billingAddress.state || undefined,
            postal_code: billingAddress.postalCode,
            country: billingAddress.country,
          },
        });

        const taxIdTypes = countryTaxIdMap.get(billingAddress.country);
        if (taxIdTypes?.[0]) {
          await stripe.customers.createTaxId(organization.stripeCustomerId, {
            type: taxIdTypes[0],
            value: taxId,
          });
        }
      }

      logger.info(`Billing info saved for org ${organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to save billing info");
      throw new ActionError("Failed to save billing information.");
    }
  });

export const completeBrandOnboardingAction = brandActionClient.action(
  async ({ ctx }) => {
    try {
      await auth.api.updateOrganization({
        body: {
          organizationId: ctx.organization.id,
          data: {
            onboardingComplete: true,
            approvalStatus: "pending",
          },
        },
        headers: await headers(),
      });

      logger.info(`Brand onboarding completed for org ${ctx.organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to complete brand onboarding");
      throw new ActionError("Failed to complete onboarding.");
    }
  },
);
