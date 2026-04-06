"use server";

import { z } from "zod";
import { deleteSessionByToken } from "@/features/auth/db";
import { adminActionClient } from "@/lib/safe-action";

export const adminRevokeSessionAction = adminActionClient
  .inputSchema(z.object({ sessionToken: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteSessionByToken(parsedInput.sessionToken);

    return { success: true };
  });
