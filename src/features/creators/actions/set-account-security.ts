"use server";

import { headers } from "next/headers";
import { accountSecuritySchema } from "@/features/creators/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

export const setAccountSecurityAction = creatorActionClient
  .inputSchema(accountSecuritySchema)
  .action(async ({ parsedInput, ctx }) => {
    const { password } = parsedInput;

    try {
      await auth.api.setPassword({
        body: {
          newPassword: password,
        },
        headers: await headers(),
      });
      logger.info(`Password set for user ${ctx.user.email}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error(
        { err: error },
        "Failed to set password during creator onboarding",
      );
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Failed to secure your account. Please try again.",
      );
    }
  });
