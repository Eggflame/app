import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { hasPassword } from "@/features/auth/db";
import { getStripeAccount } from "@/features/creators/stripe";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

export const isAuthenticated = cache(async () => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  return session ?? null;
});

export const getActiveOrganization = cache(async () => {
  const session = await isAuthenticated();

  if (!session) {
    return null;
  }

  const organizationId = session.session.activeOrganizationId;

  if (!organizationId) {
    return null;
  }

  const organization = await auth.api.getFullOrganization({
    headers: await headers(),
    query: {
      organizationId: organizationId,
    },
  });

  return organization ?? null;
});

export const setActiveOrganization = async () => {
  const orgs = await auth.api.listOrganizations({
    headers: await headers(),
  });

  if (!orgs.length) {
    throw new Error("No organizations found");
  }

  const data = await auth.api.setActiveOrganization({
    body: {
      organizationId: orgs[0].id,
      organizationSlug: orgs[0].slug,
    },
    // This endpoint requires session cookies.
    headers: await headers(),
  });
  return data ?? null;
};

/** Ensures the user is logged in and has set a password. Redirects to /login or /set-password if not. */
async function requireSession() {
  const session = await isAuthenticated();
  if (!session?.user) redirect("/login");

  if (session.user.role !== "admin") {
    const userHasPassword = await hasPassword(session.user.id);
    if (!userHasPassword) redirect("/set-password");
  }

  return { session: session.session, user: session.user };
}

/** Ensures the user is logged in, has set a password, and has an active organization. */
export async function requireAuth() {
  const result = await requireSession();

  let organization = await getActiveOrganization();
  if (!organization) {
    organization = await setActiveOrganization();
  }
  if (!organization) redirect("/login");

  return { ...result, organization };
}

const getCachedStripeCustomer = cache(async (customerId: string) => {
  return stripe.customers.retrieve(customerId);
});

const getCachedStripeAccount = cache(async (accountId: string) => {
  return getStripeAccount(accountId);
});

/** Ensures the user belongs to a brand organization with a Stripe customer. 404 for non-brands. */
export async function requireBrand() {
  const authResult = await requireAuth();
  const brand = await db.brand.findUnique({
    where: { organizationId: authResult.organization.id },
  });
  if (!brand) notFound();
  if (!brand.stripeCustomerId) notFound();

  const stripeCustomer = await getCachedStripeCustomer(brand.stripeCustomerId);

  return { ...authResult, brand, stripeCustomer };
}

/** Ensures the user belongs to a creator organization with a Stripe account. 404 for non-creators. */
export async function requireCreator() {
  const authResult = await requireAuth();
  const creator = await db.creator.findUnique({
    where: { organizationId: authResult.organization.id },
  });
  if (!creator) notFound();
  if (!creator.stripeAccountId) notFound();

  const stripeAccount = await getCachedStripeAccount(creator.stripeAccountId);

  return { ...authResult, creator, stripeAccount };
}

/** Ensures the user is an admin. Returns 404 for non-admins. Skips organization fetch. */
export async function requireAdmin() {
  const result = await requireSession();
  if (result.user.role !== "admin") notFound();
  return result;
}
