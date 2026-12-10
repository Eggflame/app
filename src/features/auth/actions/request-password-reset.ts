"use server";

import { getIP } from "better-auth/api";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { ActionError, actionClient } from "@/lib/safe-action";

const TOO_MANY = "Too many requests. Please try again in a moment.";
const FAILED = "Failed to send reset link. Please try again in a moment.";
const WINDOW_MS = 5 * 60_000;

export const requestPasswordResetAction = actionClient
  .inputSchema(z.object({ email: z.email("Enter a valid email address") }))
  .action(async ({ parsedInput }) => {
    const client = getIP(await headers(), auth.options);
    if (client) {
      const { allowed } = await rateLimit(`password-reset-client:${client}`, {
        limit: 5,
        windowMs: WINDOW_MS,
      });
      if (!allowed) throw new ActionError(TOO_MANY);
    } else {
      logger.warn("Password reset request has no client address");
    }

    const { allowed } = await rateLimit(
      `password-reset:${parsedInput.email.toLowerCase()}`,
      { limit: 3, windowMs: WINDOW_MS },
    );
    if (!allowed) throw new ActionError(TOO_MANY);

    try {
      await auth.api.requestPasswordReset({
        body: {
          email: parsedInput.email,
          redirectTo: "/reset-password",
        },
      });
    } catch (error: unknown) {
      logger.error({ err: error }, "Password reset request failed");
      throw new ActionError(FAILED);
    }
  });
