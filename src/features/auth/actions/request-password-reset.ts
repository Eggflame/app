"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import { ActionError, actionClient } from "@/lib/safe-action";

export const requestPasswordResetAction = actionClient
  .inputSchema(z.object({ email: z.email("Enter a valid email address") }))
  .action(async ({ parsedInput }) => {
    try {
      await auth.api.requestPasswordReset({
        body: {
          email: parsedInput.email,
          redirectTo: "/reset-password",
        },
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Failed to send reset link",
      );
    }
  });
