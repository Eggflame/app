"use server";

import { z } from "zod";
import { deleteSessionById } from "@/features/auth/db";
import { adminActionClient } from "@/lib/safe-action";

export const adminRevokeSessionAction = adminActionClient
  .inputSchema(z.object({ sessionId: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteSessionById(parsedInput.sessionId);

    return { success: true };
  });
