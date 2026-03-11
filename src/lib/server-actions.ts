import { headers } from "next/headers";
import {
  createSafeActionClient,
  DEFAULT_SERVER_ERROR_MESSAGE,
} from "next-safe-action";
import { getOrganizationById } from "@/features/organizations/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

export class ActionError extends Error {}

export const actionClient = createSafeActionClient({
  handleServerError(e) {
    logger.error(e.message);
    if (e instanceof ActionError) {
      return e.message;
    }

    return DEFAULT_SERVER_ERROR_MESSAGE;
  },
});

export const authActionClient = actionClient.use(async ({ next }) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user || !session.session.activeOrganizationId) {
    throw new ActionError("Unauthorized");
  }

  const organization = await getOrganizationById(
    session.session.activeOrganizationId,
  );

  if (!organization) {
    throw new ActionError("Unauthorized");
  }

  return next({
    ctx: { user: session.user, session: session.session, organization },
  });
});

export const adminActionClient = actionClient.use(async ({ next }) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) {
    throw new ActionError("Unauthorized");
  }

  if (session.user?.role !== "admin") {
    throw new ActionError("Unauthorized");
  }
  return next({ ctx: { user: session.user } });
});
