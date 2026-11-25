"use server";

import {
  deleteTeamMemberAndUser,
  getOrganizationMember,
} from "@/features/team/db";
import { removeTeammateSchema } from "@/features/team/schema";
import { logger } from "@/lib/logger";
import { ActionError, organizationActionClient } from "@/lib/safe-action";

export const removeTeammateAction = organizationActionClient
  .inputSchema(removeTeammateSchema)
  .action(async ({ parsedInput, ctx }) => {
    const member = await getOrganizationMember(parsedInput.memberId);

    if (!member || member.organizationId !== ctx.organization.id) {
      throw new ActionError("Member not found");
    }

    if (member.userId === ctx.user.id) {
      throw new ActionError("You cannot remove yourself");
    }

    const belongsElsewhere = member.user.members.some(
      (membership) => membership.organizationId !== ctx.organization.id,
    );
    if (member.user.role === "admin" || belongsElsewhere) {
      throw new ActionError("Ask Eggflame to remove this member");
    }

    try {
      await deleteTeamMemberAndUser(member.userId, member.user.email);
    } catch (error: unknown) {
      logger.error(
        {
          err: error,
          organizationId: ctx.organization.id,
          memberId: member.id,
        },
        "Failed to remove teammate",
      );
      throw new ActionError("Failed to remove member");
    }

    logger.info(
      {
        organizationId: ctx.organization.id,
        memberId: member.id,
        userId: member.userId,
      },
      "Teammate removed",
    );

    return { success: true };
  });
