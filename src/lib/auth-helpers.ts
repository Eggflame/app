import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/lib/auth";
import {
  getBrandByOrganizationId,
  getCreatorByOrganizationId,
} from "@/lib/organization";
import { db } from "@/lib/prisma";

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

export const hasPassword = async (userId: string) => {
  const account = await db.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { id: true },
  });
  return !!account;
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

/** Ensures the user is an admin. Returns 404 for non-admins. Skips organization fetch. */
export async function requireAdmin() {
  const result = await requireSession();
  if (result.user.role !== "admin") notFound();
  return result;
}

export const requireCreator = cache(async () => {
  const result = await requireAuth();
  if (result.user.role === "admin") notFound();

  const creator = await getCreatorByOrganizationId(result.organization.id);
  if (!creator) notFound();

  return { ...result, creator };
});

export const requireBrand = cache(async () => {
  const result = await requireAuth();
  if (result.user.role === "admin") notFound();

  const brand = await getBrandByOrganizationId(result.organization.id);
  if (!brand) notFound();

  return {
    ...result,
    brand: {
      id: brand.id,
      organizationId: brand.organizationId,
      name: result.organization.name,
    },
  };
});
