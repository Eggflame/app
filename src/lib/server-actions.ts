import { headers } from "next/headers";
import {
  createSafeActionClient,
  DEFAULT_SERVER_ERROR_MESSAGE,
} from "next-safe-action";
import { getStripeAccount } from "@/features/creators/stripe";
import { getOrganizationById } from "@/features/organizations/db";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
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
  if (ctx.organization.type !== "brand") {
    throw new ActionError("This action requires a brand organization");
  }

  if (!ctx.organization.stripeCustomerId) {
    throw new ActionError("Brand organization is missing a Stripe customer");
  }

  const stripeCustomer = await stripe.customers.retrieve(
    ctx.organization.stripeCustomerId,
  );

  return next({ ctx: { ...ctx, stripeCustomer } });
});

export const creatorActionClient = authActionClient.use(
  async ({ next, ctx }) => {
    if (ctx.organization.type !== "creator") {
      throw new ActionError("This action requires a creator organization");
    }

    if (!ctx.organization.stripeAccountId) {
      throw new ActionError("Creator organization is missing a Stripe account");
    }

    const stripeAccount = await getStripeAccount(
      ctx.organization.stripeAccountId,
    );

    return next({ ctx: { ...ctx, stripeAccount } });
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
  return next({ ctx: { user: session.user } });
});
