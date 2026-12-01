"use server";

import { deleteOrganizationApiKey } from "@/features/api-keys/db";
import { revokeApiKeySchema } from "@/features/api-keys/schema";
import { logger } from "@/lib/logger";
import { ActionError, organizationActionClient } from "@/lib/safe-action";

export const revokeApiKeyAction = organizationActionClient
  .inputSchema(revokeApiKeySchema)
  .action(async ({ parsedInput, ctx }) => {
    const deleted = await deleteOrganizationApiKey(
      ctx.organization.id,
      parsedInput.keyId,
    );

    if (!deleted) {
      throw new ActionError("API key not found");
    }

    logger.info(
      { organizationId: ctx.organization.id, apiKeyId: parsedInput.keyId },
      "API key revoked",
    );

    return { success: true };
  });
