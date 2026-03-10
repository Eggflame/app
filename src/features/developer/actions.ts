"use server";

import { z } from "zod";
import { deleteApiKey, updateApiKey } from "@/features/developer/db";
import { adminActionClient } from "@/lib/server-actions";

export const adminToggleApiKeyAction = adminActionClient
  .inputSchema(z.object({ apiKeyId: z.string(), enabled: z.boolean() }))
  .action(async ({ parsedInput }) => {
    await updateApiKey(parsedInput.apiKeyId, { enabled: parsedInput.enabled });

    return { success: true };
  });

export const adminDeleteApiKeyAction = adminActionClient
  .inputSchema(z.object({ apiKeyId: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteApiKey(parsedInput.apiKeyId);

    return { success: true };
  });
