"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { getUserByEmail } from "@/features/auth/db";
import { invitationMagicLinkBody } from "@/features/auth/invitation-link";
import { deleteTeamMemberAndUser } from "@/features/team/db";
import { inviteTeammateSchema } from "@/features/team/schema";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, organizationActionClient } from "@/lib/safe-action";

const DUPLICATE_EMAIL_MESSAGE = "An account with this email already exists.";

export const inviteTeammateAction = organizationActionClient
  .inputSchema(inviteTeammateSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { email } = parsedInput;

    const existing = await getUserByEmail(email);
    if (existing) {
      throw new ActionError(DUPLICATE_EMAIL_MESSAGE);
    }

    let createdUserId: string;
    try {
      const result = await auth.api.createUser({
        body: {
          email,
          name: "",
          role: "user",
        },
      });

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }
      createdUserId = result.user.id;
    } catch (error: unknown) {
      if (error instanceof ActionError) throw error;
      if (
        isAPIError(error) &&
        /already exists|duplicate/i.test(error.message ?? "")
      ) {
        throw new ActionError(DUPLICATE_EMAIL_MESSAGE);
      }
      logger.error({ err: error }, "Failed to invite teammate");
      if (isAPIError(error)) throw new ActionError(error.message);
      throw new ActionError("Failed to invite teammate");
    }

    try {
      const member = await auth.api.addMember({
        body: {
          userId: createdUserId,
          organizationId: ctx.organization.id,
          role: "member",
        },
      });

      if (!member) {
        throw new ActionError("Failed to add member");
      }
    } catch (error: unknown) {
      await deleteTeamMemberAndUser(createdUserId).catch((cleanupError) => {
        logger.error(
          { err: cleanupError, userId: createdUserId },
          "Failed to clean up user after addMember failure",
        );
      });
      if (error instanceof ActionError) throw error;
      logger.error({ err: error }, "Failed to invite teammate");
      if (isAPIError(error)) throw new ActionError(error.message);
      throw new ActionError("Failed to invite teammate");
    }

    try {
      await auth.api.signInMagicLink({
        body: invitationMagicLinkBody(email),
        headers: await headers(),
      });
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to send invitation link");
      await deleteTeamMemberAndUser(createdUserId, email).catch(
        (cleanupError) => {
          logger.error(
            { err: cleanupError, userId: createdUserId },
            "Failed to clean up user after invitation link failure",
          );
        },
      );
      if (isAPIError(error)) throw new ActionError(error.message);
      throw new ActionError("Failed to send invitation email");
    }

    logger.info(
      { organizationId: ctx.organization.id, userId: createdUserId },
      "Teammate invited",
    );

    return { userId: createdUserId };
  });
