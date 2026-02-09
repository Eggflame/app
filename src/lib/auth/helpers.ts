import { headers } from "next/headers";
import { cache } from "react";
import { auth } from ".";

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
    const organization = await setActiveOrganization();
    return organization;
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
