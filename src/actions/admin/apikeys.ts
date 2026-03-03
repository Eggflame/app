"use server";

import { z } from "zod";
import { db } from "@/lib/prisma";
import { adminActionClient } from "../client";

export const adminToggleApiKeyAction = adminActionClient
  .inputSchema(z.object({ apiKeyId: z.string(), enabled: z.boolean() }))
  .action(async ({ parsedInput }) => {
    await db.apikey.update({
      where: { id: parsedInput.apiKeyId },
      data: { enabled: parsedInput.enabled },
    });

    return { success: true };
  });

export const adminDeleteApiKeyAction = adminActionClient
  .inputSchema(z.object({ apiKeyId: z.string() }))
  .action(async ({ parsedInput }) => {
    await db.apikey.delete({
      where: { id: parsedInput.apiKeyId },
    });

    return { success: true };
  });
