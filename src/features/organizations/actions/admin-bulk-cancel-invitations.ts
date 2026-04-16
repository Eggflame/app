"use server";

import { z } from "zod";
import { db } from "@/lib/prisma";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkCancelInvitationsAction = adminActionClient
  .inputSchema(
    z.object({
      invitationIds: z.array(z.string()).min(1),
    }),
  )
  .action(async ({ parsedInput }) => {
    const invitations = await db.invitation.findMany({
      where: { id: { in: parsedInput.invitationIds } },
      select: { id: true, status: true },
    });

    const pending = invitations.filter((i) => i.status === "pending");
    const skipped = invitations.filter((i) => i.status !== "pending");

    if (pending.length > 0) {
      await db.invitation.updateMany({
        where: { id: { in: pending.map((i) => i.id) } },
        data: { status: "canceled" },
      });
    }

    return {
      canceled: pending.map((i) => i.id),
      skipped: skipped.map((i) => ({
        id: i.id,
        reason: `Invitation is ${i.status}, only pending invitations can be canceled`,
      })),
    };
  });
