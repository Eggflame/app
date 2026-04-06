"use server";

import { z } from "zod";
import { deleteSessionsByUserId } from "@/features/auth/db";
import { adminActionClient } from "@/lib/safe-action";

export const adminRevokeAllUserSessionsAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteSessionsByUserId(parsedInput.userId);

    return { success: true };
  });
