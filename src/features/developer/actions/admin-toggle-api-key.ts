"use server";

import { z } from "zod";
import { updateApiKey } from "@/features/developer/db";
import { adminActionClient } from "@/lib/safe-action";

export const adminToggleApiKeyAction = adminActionClient
  .inputSchema(z.object({ apiKeyId: z.string(), enabled: z.boolean() }))
  .action(async ({ parsedInput }) => {
    await updateApiKey(parsedInput.apiKeyId, { enabled: parsedInput.enabled });

    return { success: true };
  });
