"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { returnValidationErrors } from "next-safe-action";
import { changePasswordSchema } from "@/features/account/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, sessionActionClient } from "@/lib/safe-action";

export const changeAccountPasswordAction = sessionActionClient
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
      if (isAPIError(error) && error.body?.code === "INVALID_PASSWORD") {
        return returnValidationErrors(changePasswordSchema, {
          currentPassword: { _errors: ["Current password is incorrect."] },
        });
      }
      logger.error({ err: error }, "Failed to change password");
      if (isAPIError(error)) throw new ActionError(error.message);
      throw new ActionError("Failed to change password");
    }

    logger.info("Password changed successfully");
  });
