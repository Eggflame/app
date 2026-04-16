"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkRemoveMembersAction = adminActionClient
  .inputSchema(
    z.object({
      organizationId: z.string(),
      memberIds: z.array(z.string()).min(1),
    }),
  )
  .action(async ({ parsedInput }) => {
    const removed: string[] = [];
    const skipped: { id: string; reason: string }[] = [];

    for (const memberId of parsedInput.memberIds) {
      try {
        await auth.api.removeMember({
          body: {
            organizationId: parsedInput.organizationId,
            memberIdOrEmail: memberId,
          },
          headers: await headers(),
        });
        removed.push(memberId);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Failed to remove member";
        skipped.push({ id: memberId, reason: message });
      }
    }

    return { removed, skipped };
  });
