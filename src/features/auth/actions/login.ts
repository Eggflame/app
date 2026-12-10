"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { loginSchema } from "@/features/auth/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { ActionError, actionClient } from "@/lib/safe-action";

export const loginAction = actionClient
  .inputSchema(loginSchema)
  .action(async ({ parsedInput }) => {
    const { email, password, rememberMe } = parsedInput;

    const { allowed } = await rateLimit(`login:${email.toLowerCase()}`, {
      limit: 5,
      windowMs: 60_000,
    });
    if (!allowed) {
      throw new ActionError("Too many requests. Please try again in a moment.");
    }

    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (session?.user) {
      throw new ActionError("You are already logged in");
    }

    try {
      await auth.api.signInEmail({
        body: {
          email,
          password,
          rememberMe,
        },
      });
    } catch (error: unknown) {
      // Better Auth throws APIError("UNAUTHORIZED", ...) on bad credentials.
      // Treat 4xx as a creds problem; surface anything else (5xx, network,
      // unknown) as a service-level error so the user knows it's not them.
      if (isAPIError(error) && error.statusCode < 500) {
        throw new ActionError("Invalid email or password");
      }
      logger.error({ err: error }, "Login failed unexpectedly");
      throw new ActionError(
        "Login is temporarily unavailable. Please try again in a moment.",
      );
    }

    logger.info("User logged in successfully");
  });
