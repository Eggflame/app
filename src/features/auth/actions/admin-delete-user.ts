"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { adminActionClient } from "@/lib/safe-action";

export const adminDeleteUserAction = adminActionClient
  .inputSchema(z.object({ userId: z.string() }))
  .action(async ({ parsedInput }) => {
    await auth.api.removeUser({
      body: { userId: parsedInput.userId },
      headers: await headers(),
    });

    return { success: true };
  });
