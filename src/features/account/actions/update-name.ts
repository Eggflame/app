"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { accountNameSchema } from "@/features/account/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, organizationActionClient } from "@/lib/safe-action";

export const updateAccountNameAction = organizationActionClient
  .inputSchema(accountNameSchema)
  .action(async ({ parsedInput }) => {
    try {
      await auth.api.updateUser({
        body: { name: parsedInput.name },
        headers: await headers(),
      });
    } catch (error) {
      logger.error({ err: error }, "Failed to update account name");
      if (isAPIError(error)) throw new ActionError(error.message);
      throw new ActionError("Could not save your name");
    }
    return { name: parsedInput.name };
  });
