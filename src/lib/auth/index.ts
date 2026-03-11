import { pretty, render } from "@react-email/render";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin, apiKey, emailOTP, organization } from "better-auth/plugins";
import { ObjectId } from "bson";
import { OtpEmail } from "@/emails/otp-email";
import { email } from "../email";
import { db } from "../prisma";
import { stripe } from "../stripe";

export const auth = betterAuth({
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
            stripeCustomerId: {
              type: "string",
              required: true,
            },
            billingAddress: {
              type: "json",
              required: false,
            },
            taxId: {
              type: "string",
              required: false,
            },
          },
        },
      },
      organizationHooks: {
        afterCreateOrganization: async ({ organization, user }) => {
          try {
            const customer = await stripe.customers.create({
              email: user.email,
              name: organization.name,
              address:
                organization.type === "brand" ? organization.address : null,
            });
            // TODO: Brand tax ids.
          } catch (e) {}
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
  ],
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
  },
  rateLimit: {
    enabled: true,
    window: 60, // 1 minute
    max: 10, // 10 requests per minute
  },
  user: {
    additionalFields: {
      onboardingComplete: {
        type: "boolean",
        required: false,
      },
    },
  },
});

export type Auth = typeof auth;
