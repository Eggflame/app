"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { createApiKeySchema } from "@/features/api-keys/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, organizationActionClient } from "@/lib/safe-action";

export const createApiKeyAction = organizationActionClient
  .inputSchema(createApiKeySchema)
  .action(async ({ parsedInput, ctx }) => {
    try {
      const created = await auth.api.createApiKey({
        body: { name: parsedInput.name, organizationId: ctx.organization.id },
        headers: await headers(),
      });

      logger.info(
        { organizationId: ctx.organization.id, apiKeyId: created.id },
        "API key created",
      );

      return { id: created.id, key: created.key };
    } catch (error: unknown) {
      logger.error(
        { err: error, organizationId: ctx.organization.id },
        "Failed to create API key",
      );
      if (isAPIError(error)) throw new ActionError(error.message);
      throw new ActionError("Failed to create API key");
    }
  });
