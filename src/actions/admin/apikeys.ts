"use server";

import { z } from "zod";
import { deleteApiKey, updateApiKey } from "@/db/apikeys";
import { adminActionClient } from "../client";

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
