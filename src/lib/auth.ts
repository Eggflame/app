import { apiKey } from "@better-auth/api-key";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin, magicLink, organization } from "better-auth/plugins";
import { ObjectId } from "bson";
import { pretty, render } from "react-email";
import { APP_NAME } from "@/config/app";
import { AUTH_COOKIE_PREFIX } from "@/config/auth";
import { InvitationEmail } from "@/emails/invitation-email";
import { ResetPasswordEmail } from "@/emails/reset-password-email";
import { email } from "@/lib/email";
import { logger } from "@/lib/logger";
import {
  organizationAccessControl,
  organizationRoles,
} from "@/lib/organization-roles";
import { db } from "@/lib/prisma";
import { rateLimitStorage } from "@/lib/rate-limit";

const organizationPlugin = organization({
  allowUserToCreateOrganization: false,
  ac: organizationAccessControl,
  roles: organizationRoles,
});

const authSetup = () =>
  betterAuth({
    disabledPaths: [
      ...Object.values(organizationPlugin.endpoints)
        .map((endpoint): unknown => endpoint.path)
        .filter((path): path is string => typeof path === "string"),
      "/admin/update-user",
    ],
    database: prismaAdapter(db, {
      provider: "mongodb",
    }),
    advanced: {
      cookiePrefix: AUTH_COOKIE_PREFIX,
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for"],
        // Google's front end appends the client address as the last X-Forwarded-For entry. Better Auth reads from the right only when trustedProxies is non-empty, and no client has 0.0.0.0.
        trustedProxies: ["0.0.0.0/32"],
      },
      useSecureCookies: process.env.NODE_ENV === "production",
      database: {
        generateId: () => new ObjectId().toString(),
      },
    },
    appName: APP_NAME,
    trustedOrigins: [process.env.NEXT_PUBLIC_APP_URL].filter(
      (url): url is string => Boolean(url),
    ),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        const html = await pretty(await render(ResetPasswordEmail({ url })));

        await email.send({
          to: user.email,
          subject: "Reset your password",
          html,
          replyTo: "support@eggflame.com",
        });
      },
      onPasswordReset: async ({ user }) => {
        await db.user.update({
          where: { id: user.id },
          data: { emailVerified: true },
        });
      },
    },
    plugins: [
      admin(),
      organizationPlugin,
      magicLink({
        sendMagicLink: async ({ email: to, url }) => {
          const html = await pretty(await render(InvitationEmail({ url })));

          await email.send({
            to,
            subject: "You have been invited to Eggflame",
            html,
            text: `Sign in to Eggflame: ${url}`,
            replyTo: "support@eggflame.com",
          });
        },
        disableSignUp: true,
        expiresIn: 60 * 60 * 24 * 7, // 7 days
      }),
      apiKey({
        references: "organization",
        schema: { apikey: { modelName: "apiKey" } },
        keyExpiration: {
          defaultExpiresIn: null,
          disableCustomExpiresTime: true,
        },
        rateLimit: {
          enabled: true,
          timeWindow: 60 * 60 * 1000,
          maxRequests: Number(process.env.API_KEY_RATE_LIMIT_MAX) || 1000,
        },
      }),
      nextCookies(),
    ],
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // 1 day
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60, // 5 minutes
      },
    },
    rateLimit: {
      enabled: process.env.DISABLE_RATE_LIMIT !== "true",
      window: 60, // 1 minute
      max: 30, // 30 requests per minute
      customStorage: rateLimitStorage,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-in/magic-link": { window: 60, max: 3 },
        "/request-password-reset": { window: 300, max: 3 },
      },
    },
    user: {
      deleteUser: { enabled: false },
      changeEmail: { enabled: false },
    },
    databaseHooks: {
      session: {
        create: {
          after: async (session) => {
            logger.info(
              { userId: session.userId, sessionId: session.id },
              "Session created",
            );
          },
        },
      },
    },
  });

const globalForAuth = globalThis as unknown as {
  auth: ReturnType<typeof authSetup> | undefined;
};

globalForAuth.auth ??= authSetup();

export const auth = globalForAuth.auth;

export type Auth = typeof auth;
