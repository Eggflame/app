"use server";

import { z } from "zod";
import { deleteSessionByToken, deleteSessionsByUserId } from "@/db/sessions";
import { adminActionClient } from "../client";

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
