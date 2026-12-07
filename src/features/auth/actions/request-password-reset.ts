"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { ActionError, actionClient } from "@/lib/safe-action";

export const requestPasswordResetAction = actionClient
  .inputSchema(z.object({ email: z.email("Enter a valid email address") }))
  .action(async ({ parsedInput }) => {
    const { allowed } = rateLimit(
      `password-reset:${parsedInput.email.toLowerCase()}`,
      { limit: 3, windowMs: 5 * 60_000 },
    );
    if (!allowed) {
      throw new ActionError("Too many requests. Please try again in a moment.");
    }

    try {
      await auth.api.requestPasswordReset({
        body: {
          email: parsedInput.email,
          redirectTo: "/reset-password",
        },
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error ? error.message : "Failed to send reset link",
      );
    }
  });
