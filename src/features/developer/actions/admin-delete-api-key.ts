"use server";

import { z } from "zod";
import { deleteApiKey } from "@/features/developer/db";
import { adminActionClient } from "@/lib/safe-action";

export const adminDeleteApiKeyAction = adminActionClient
  .inputSchema(z.object({ apiKeyId: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteApiKey(parsedInput.apiKeyId);

    return { success: true };
  });
