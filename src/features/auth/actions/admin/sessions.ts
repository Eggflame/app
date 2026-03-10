"use server";

import { z } from "zod";
import {
  deleteSessionByToken,
  deleteSessionsByUserId,
} from "@/features/auth/db";
import { adminActionClient } from "@/lib/server-actions";

export const adminRevokeSessionAction = adminActionClient
  .inputSchema(z.object({ sessionToken: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteSessionByToken(parsedInput.sessionToken);

    return { success: true };
  });

export const adminRevokeAllUserSessionsAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await deleteSessionsByUserId(parsedInput.userId);

    return { success: true };
  });
