"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const removeMemberSchema = z.object({
  organizationId: z.string(),
  memberId: z.string(),
});

export const adminRemoveMemberAction = adminActionClient
  .inputSchema(removeMemberSchema)
  .action(async ({ parsedInput }) => {
    try {
      await auth.api.removeMember({
        body: {
          organizationId: parsedInput.organizationId,
          memberIdOrEmail: parsedInput.memberId,
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Failed to remove member";
      throw new ActionError(message);
    }

    return { success: true };
  });
