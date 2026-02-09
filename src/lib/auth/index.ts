import { MagicLinkEmail } from "@/emails/magic-link";
import { pretty, render } from "@react-email/render";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin, magicLink, organization } from "better-auth/plugins";
import { ObjectId } from "bson";
import { email } from "../email";
import { prisma } from "../prisma";

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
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
    organization({
      allowUserToCreateOrganization: false,
      schema: {
        organization: {
          additionalFields: {
            type: {
              type: ["brand", "creator"],
              required: true,
              defaultValue: "creator",
            },
            onboardingComplete: {
              type: "boolean",
              required: false,
            },
          },
        },
      },
    }),
    magicLink({
      sendMagicLink: async ({ email: to, url }) => {
        const html = await pretty(
          await render(MagicLinkEmail({ actionUrl: url })),
        );

        await email.send({
          to,
          subject: "Complete your registration",
          html,
        });
      },
      disableSignUp: true, // Only allow sign-in/invite, we will update this later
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
