import { headers } from "next/headers";
import {
  createSafeActionClient,
  DEFAULT_SERVER_ERROR_MESSAGE,
} from "next-safe-action";
import { getOrganizationById } from "@/features/admins/db";
import { getStripeAccount } from "@/features/creators/stripe";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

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

export const sessionActionClient = actionClient.use(async ({ next }) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) {
    throw new ActionError("Unauthorized");
  }
  return next({ ctx: { user: session.user, session: session.session } });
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

export const brandActionClient = authActionClient.use(async ({ next, ctx }) => {
  const brand = await db.brand.findUnique({
    where: { organizationId: ctx.organization.id },
  });
  if (!brand) {
    throw new ActionError("This action requires a brand organization");
  }

  if (!brand.stripeCustomerId) {
    throw new ActionError("Brand organization is missing a Stripe customer");
  }

  const stripeCustomer = await stripe.customers.retrieve(
    brand.stripeCustomerId,
  );

  return next({ ctx: { ...ctx, brand, stripeCustomer } });
});

export const creatorActionClient = authActionClient.use(
  async ({ next, ctx }) => {
    const creator = await db.creator.findUnique({
      where: { organizationId: ctx.organization.id },
    });
    if (!creator) {
      throw new ActionError("This action requires a creator organization");
    }

    if (!creator.stripeAccountId) {
      throw new ActionError("Creator organization is missing a Stripe account");
    }

    const stripeAccount = await getStripeAccount(creator.stripeAccountId);

    return next({ ctx: { ...ctx, creator, stripeAccount } });
  },
);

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

  const platform = session.session.activeOrganizationId
    ? await db.platform.findUnique({
        where: { organizationId: session.session.activeOrganizationId },
      })
    : null;

  return next({ ctx: { user: session.user, platform } });
});
