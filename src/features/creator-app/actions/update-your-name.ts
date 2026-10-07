"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { yourNameSchema } from "@/features/creator-app/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

export const updateYourNameAction = creatorActionClient
  .inputSchema(yourNameSchema)
  .action(async ({ parsedInput }) => {
    try {
      await auth.api.updateUser({
        body: { name: parsedInput.name },
        headers: await headers(),
      });
    } catch (error) {
      logger.error({ err: error }, "Failed to update creator user name");
      if (isAPIError(error)) throw new ActionError(error.message);
      throw new ActionError("Could not save your name");
    }
    return { name: parsedInput.name };
  });
