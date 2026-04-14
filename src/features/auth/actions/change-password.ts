"use server";

import { headers } from "next/headers";
import { changePasswordSchema } from "@/features/auth/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, sessionActionClient } from "@/lib/safe-action";

export const changePasswordAction = sessionActionClient
  .inputSchema(changePasswordSchema)
  .action(async ({ parsedInput }) => {
    const { currentPassword, newPassword } = parsedInput;

    try {
      await auth.api.changePassword({
        body: {
          currentPassword,
          newPassword,
          revokeOtherSessions: false,
        },
        headers: await headers(),
      });
    } catch (error) {
      logger.error({ error }, "Failed to change password");
      throw new ActionError(
        error instanceof Error ? error.message : "Failed to change password",
      );
    }

    logger.info("Password changed successfully");
  });
