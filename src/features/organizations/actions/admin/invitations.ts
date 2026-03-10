"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import { adminActionClient } from "@/lib/server-actions";

export const adminCancelInvitationAction = adminActionClient
  .inputSchema(z.object({ invitationId: z.string() }))
  .action(async ({ parsedInput }) => {
    await auth.api.cancelInvitation({
      body: { invitationId: parsedInput.invitationId },
      headers: {},
    });

    return { success: true };
  });
