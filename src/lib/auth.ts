import { OtpEmail } from "@/emails/otp-email";
import { createStripeAccount } from "@/features/creators/stripe";
import { updateOrganization } from "@/features/organizations/db";
import { email } from "@/lib/email";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { apiKey } from "@better-auth/api-key";
import { pretty, render } from "@react-email/render";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin, emailOTP, organization, testUtils } from "better-auth/plugins";
import { ObjectId } from "bson";

const authSetup = () =>
  betterAuth({
    database: prismaAdapter(db, {
      provider: "mongodb",
    }),
    advanced: {
      cookiePrefix: "egflm",
      database: {
        generateId: () => new ObjectId().toString(),
      },
    },
    appName: "Eggflame",
    emailAndPassword: {
      enabled: true,
    },
    plugins: [
      admin(),
      apiKey({
        rateLimit: {
          enabled: true,
          timeWindow: 1000 * 60 * 60 * 24, // 1 day
          maxRequests: 100, // 100 requests per day
        },
      }),
      organization({
        allowUserToCreateOrganization: false,
        schema: {
          organization: {
            additionalFields: {
              type: {
                type: ["brand", "creator", "admin"],
                required: true,
                defaultValue: "creator",
              },
              onboardingComplete: {
                type: "boolean",
                required: false,
              },
              // For brands
              stripeCustomerId: {
                type: "string",
                required: false,
              },
              // For creators
              stripeAccountId: {
                type: "string",
                required: false,
              },
              billingAddress: {
                type: "json",
                required: false,
              },
              taxId: {
                type: "string",
                required: false,
              },
              approvalStatus: {
                type: ["pending", "approved", "rejected"],
                required: false,
              },
            },
          },
        },
        organizationHooks: {
          afterCreateOrganization: async ({ organization, user }) => {
            if (organization.type === "creator") {
              try {
                const account = await createStripeAccount({
                  email: user.email,
                  organizationId: organization.id,
                  organizationName: organization.name,
                });
                const updatedCreator = await updateOrganization(
                  organization.id,
                  {
                    stripeAccountId: account.id,
                  },
                );
                logger.info(
                  `Created empty account ${account.id} for creator ${updatedCreator.id}`,
                );
              } catch (e) {
                logger.error(
                  { error: e, organizationId: organization.id },
                  "Failed to create Stripe account for creator",
                );
              }
            }

            if (organization.type === "brand") {
              try {
                const customer = await stripe.customers.create({
                  email: user.email,
                  name: organization.name,
                  address: organization.address,
                });
                const updateBrand = await updateOrganization(organization.id, {
                  stripeCustomerId: customer.id,
                });
                logger.info(
                  `Created stripe customer ${customer.id} for brand ${updateBrand.id}`,
                );
                // TODO: Brand tax ids.
              } catch (e) {
                logger.error(
                  { error: e, organizationId: organization.id },
                  "Failed to create Stripe customer for brand",
                );
              }
            }
          },
        },
      }),
      emailOTP({
        sendVerificationOTP: async ({ email: to, otp, type }) => {
          const baseUrl =
            process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
          const url = new URL(`${baseUrl}/verify-otp`);
          url.searchParams.set("email", to);
          url.searchParams.set("otp", otp);
          const validationLink = url.toString();
          const html = await pretty(
            await render(OtpEmail({ otp, type, validationLink })),
          );

          const subjects = {
            "sign-in": "You have been invited to Eggflame",
            "email-verification": "Verify your email",
            "forget-password": "Reset your password",
            "change-email": "Change your email",
          };

          await email.send({
            to,
            subject: subjects[type],
            html,
          });
        },
        disableSignUp: true,
      }),
      nextCookies(),
      ...(process.env.STRIPE_MOCK === "true" ? [testUtils()] : []),
    ],
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // 1 day
    },
    rateLimit: {
      enabled: process.env.DISABLE_RATE_LIMIT !== "true",
      window: 60, // 1 minute
      max: 10, // 10 requests per minute
    },
    user: {},
  });

const globalForAuth = globalThis as unknown as {
  auth: ReturnType<typeof authSetup> | undefined;
};

if (process.env.NODE_ENV !== "production") {
  globalForAuth.auth ??= authSetup();
}

export const auth =
  process.env.NODE_ENV === "production"
    ? authSetup()
    : (globalForAuth.auth as ReturnType<typeof authSetup>);

export type Auth = typeof auth;
