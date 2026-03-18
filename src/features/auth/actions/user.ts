"use server";
import { headers } from "next/headers";
import { setPasswordSchema } from "@/features/auth/schemas/user";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, authActionClient } from "@/lib/server-actions";

export const setPasswordAction = authActionClient
  .inputSchema(setPasswordSchema)
  .action(async ({ parsedInput }) => {
    const { password } = parsedInput;

    try {
      await auth.api.setPassword({
        body: {
          newPassword: password,
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while setting password",
      );
    }

    logger.info("Password set successfully");
  });
