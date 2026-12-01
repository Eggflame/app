"use server";

import { deleteOrganizationApiKey } from "@/features/api-keys/db";
import { adminRevokeApiKeySchema } from "@/features/api-keys/schema";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminRevokeApiKeyAction = adminActionClient
  .inputSchema(adminRevokeApiKeySchema)
  .action(async ({ parsedInput, ctx }) => {
    const deleted = await deleteOrganizationApiKey(
      parsedInput.organizationId,
      parsedInput.keyId,
    );

    if (!deleted) {
      throw new ActionError("API key not found");
    }

    logger.info(
      {
        organizationId: parsedInput.organizationId,
        apiKeyId: parsedInput.keyId,
        adminId: ctx.user.id,
      },
      "API key revoked by admin",
    );

    return { success: true };
  });
