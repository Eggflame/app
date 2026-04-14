"use server";

import { headers } from "next/headers";
import { updateAccountSchema } from "@/features/auth/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, sessionActionClient } from "@/lib/safe-action";

export const updateAccountAction = sessionActionClient
  .inputSchema(updateAccountSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { name, email } = parsedInput;

    try {
      if (name !== ctx.user.name) {
        await auth.api.updateUser({
          body: { name },
          headers: await headers(),
        });
      }

      if (email !== ctx.user.email) {
        await auth.api.changeEmail({
          body: { newEmail: email },
          headers: await headers(),
        });
      }
    } catch (error) {
      logger.error({ error }, "Failed to update account");
      throw new ActionError(
        error instanceof Error ? error.message : "Failed to update account",
      );
    }

    logger.info("Account updated successfully");
  });
