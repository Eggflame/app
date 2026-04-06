"use server";

import { headers } from "next/headers";
import { loginSchema } from "@/features/auth/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, actionClient } from "@/lib/safe-action";

export const loginAction = actionClient
  .inputSchema(loginSchema)
  .action(async ({ parsedInput }) => {
    const { email, password, rememberMe } = parsedInput;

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
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while logging in",
      );
    }

    logger.info("User logged in successfully");
  });
