"use server";

import { z } from "zod";
import { db } from "@/lib/prisma";
import { adminActionClient } from "../client";

export const adminRevokeSessionAction = adminActionClient
  .inputSchema(z.object({ sessionToken: z.string() }))
  .action(async ({ parsedInput }) => {
    await db.session.delete({
      where: { token: parsedInput.sessionToken },
    });

    return { success: true };
  });

export const adminRevokeAllUserSessionsAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await db.session.deleteMany({
      where: { userId: parsedInput.userId },
    });

    return { success: true };
  });
