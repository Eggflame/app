import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn(),
      getFullOrganization: vi.fn(),
      listOrganizations: vi.fn(),
      setActiveOrganization: vi.fn(),
    },
  },
}));

vi.mock("@/lib/prisma");

vi.mock("@/lib/organization", () => ({
  getBrandByOrganizationId: vi.fn(),
  getCreatorByOrganizationId: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
  getBrandByOrganizationId,
  getCreatorByOrganizationId,
} from "@/lib/organization";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  getActiveOrganization,
  hasPassword,
  isAuthenticated,
  requireAdmin,
  requireAuth,
  requireBrand,
  requireCreator,
  setActiveOrganization,
} from "./auth-helpers";

function session(overrides: Record<string, unknown> = {}) {
  return {
    session: { id: "ses_1", activeOrganizationId: "org_1" },
    user: { id: "usr_1", role: "admin" },
    ...overrides,
  };
}

const ORG = { id: "org_1", name: "Eggflame", slug: "eggflame" };
const NO_ACTIVE_ORG_SESSION = session({
  session: { id: "ses_1", activeOrganizationId: null },
});

function setSession(value: ReturnType<typeof session> | null) {
  resolve(auth.api.getSession, value);
}

function setOrgs(orgs: { id: string; slug: string }[]) {
  resolve(auth.api.listOrganizations, orgs);
}

beforeEach(() => {
  vi.clearAllMocks();
  setSession(session());
  resolve(auth.api.getFullOrganization, ORG);
  resolve(db.account.findFirst, { id: "acc_1" });
});

describe("hasPassword", () => {
  it("looks for a credential account for the user", async () => {
    resolve(db.account.findFirst, {
      id: "acc_1",
    });

    await hasPassword("usr_1");

    expect(db.account.findFirst).toHaveBeenCalledWith({
      where: { userId: "usr_1", providerId: "credential" },
      select: { id: true },
    });
  });

  it("returns true when a credential account exists", async () => {
    resolve(db.account.findFirst, {
      id: "acc_1",
    });
    expect(await hasPassword("usr_1")).toBe(true);
  });

  it("returns false when no credential account exists", async () => {
    resolve(db.account.findFirst, null);
    expect(await hasPassword("usr_1")).toBe(false);
  });
});

describe("isAuthenticated", () => {
  it("returns the Better Auth session, passing the request headers", async () => {
    const result = await isAuthenticated();

    expect(result).toEqual(session());
    expect(auth.api.getSession).toHaveBeenCalledWith({
      headers: expect.any(Headers),
    });
  });

  it("coalesces a missing session to null", async () => {
    setSession(null);
    expect(await isAuthenticated()).toBeNull();
  });
});

describe("getActiveOrganization", () => {
  it("returns null when unauthenticated without fetching the organization", async () => {
    setSession(null);

    expect(await getActiveOrganization()).toBeNull();
    expect(auth.api.getFullOrganization).not.toHaveBeenCalled();
  });

  it("returns null when the session has no active organization id", async () => {
    setSession(NO_ACTIVE_ORG_SESSION);

    expect(await getActiveOrganization()).toBeNull();
    expect(auth.api.getFullOrganization).not.toHaveBeenCalled();
  });

  it("fetches the full organization by the active id", async () => {
    expect(await getActiveOrganization()).toEqual(ORG);
    expect(auth.api.getFullOrganization).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      query: { organizationId: "org_1" },
    });
  });

  it("coalesces a missing organization to null", async () => {
    resolve(auth.api.getFullOrganization, null);
    expect(await getActiveOrganization()).toBeNull();
  });
});

describe("setActiveOrganization", () => {
  it("activates the first listed organization", async () => {
    setOrgs([
      { id: "org_a", slug: "a" },
      { id: "org_b", slug: "b" },
    ]);
    resolve(auth.api.setActiveOrganization, { id: "org_a" });

    expect(await setActiveOrganization()).toEqual({ id: "org_a" });
    expect(auth.api.setActiveOrganization).toHaveBeenCalledWith({
      body: { organizationId: "org_a", organizationSlug: "a" },
      headers: expect.any(Headers),
    });
  });

  it("throws when the user has no organizations", async () => {
    setOrgs([]);

    await expect(setActiveOrganization()).rejects.toThrow(
      "No organizations found",
    );
    expect(auth.api.setActiveOrganization).not.toHaveBeenCalled();
  });

  it("coalesces an undefined API result to null", async () => {
    setOrgs([{ id: "org_a", slug: "a" }]);
    vi.mocked(auth.api.setActiveOrganization).mockResolvedValue(
      undefined as never,
    );

    expect(await setActiveOrganization()).toBeNull();
  });
});

describe("requireAuth", () => {
  it("redirects to /login when unauthenticated", async () => {
    setSession(null);

    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(redirect).toHaveBeenCalledWith("/login");
  });

  it("redirects a non-admin without a password to /set-password", async () => {
    setSession(session({ user: { id: "usr_2", role: "member" } }));
    resolve(db.account.findFirst, null);

    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT:/set-password");
    expect(db.account.findFirst).toHaveBeenCalledWith({
      where: { userId: "usr_2", providerId: "credential" },
      select: { id: true },
    });
  });

  it("skips the password check entirely for admins", async () => {
    await requireAuth();
    expect(db.account.findFirst).not.toHaveBeenCalled();
  });

  it("returns session, user and the active organization", async () => {
    const result = await requireAuth();

    expect(result).toEqual({
      session: { id: "ses_1", activeOrganizationId: "org_1" },
      user: { id: "usr_1", role: "admin" },
      organization: ORG,
    });
  });

  it("lets a non-admin with a password through", async () => {
    setSession(session({ user: { id: "usr_2", role: "member" } }));

    const result = await requireAuth();

    expect(result.user).toEqual({ id: "usr_2", role: "member" });
    expect(result.organization).toEqual(ORG);
  });

  it("falls back to activating the first organization when none is active", async () => {
    setSession(NO_ACTIVE_ORG_SESSION);
    setOrgs([{ id: "org_9", slug: "nine" }]);
    resolve(auth.api.setActiveOrganization, { id: "org_9" });

    const result = await requireAuth();

    expect(result.organization).toEqual({ id: "org_9" });
    expect(auth.api.setActiveOrganization).toHaveBeenCalledWith({
      body: { organizationId: "org_9", organizationSlug: "nine" },
      headers: expect.any(Headers),
    });
  });

  it("redirects to /login when the fallback activation returns nothing", async () => {
    setSession(NO_ACTIVE_ORG_SESSION);
    setOrgs([{ id: "org_9", slug: "nine" }]);
    vi.mocked(auth.api.setActiveOrganization).mockResolvedValue(
      undefined as never,
    );

    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("propagates the raw error (no redirect) when the user has zero organizations", async () => {
    setSession(NO_ACTIVE_ORG_SESSION);
    setOrgs([]);

    await expect(requireAuth()).rejects.toThrow("No organizations found");
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("requireAdmin", () => {
  it("returns session and user without any organization fetch", async () => {
    const result = await requireAdmin();

    expect(result).toEqual({
      session: { id: "ses_1", activeOrganizationId: "org_1" },
      user: { id: "usr_1", role: "admin" },
    });
    expect(auth.api.getFullOrganization).not.toHaveBeenCalled();
    expect(auth.api.listOrganizations).not.toHaveBeenCalled();
  });

  it("redirects to /login when unauthenticated", async () => {
    setSession(null);

    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(notFound).not.toHaveBeenCalled();
  });

  it("404s a non-admin with a password", async () => {
    setSession(session({ user: { id: "usr_2", role: "member" } }));

    await expect(requireAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("redirects a non-admin without a password to /set-password before the 404", async () => {
    setSession(session({ user: { id: "usr_2", role: "member" } }));
    resolve(db.account.findFirst, null);

    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/set-password");
    expect(notFound).not.toHaveBeenCalled();
  });
});

describe("requireBrand", () => {
  it("returns session, user, organization and brand for a brand member", async () => {
    setSession(session({ user: { id: "usr_brand", role: "user" } }));
    resolve(auth.api.getFullOrganization, {
      id: "org_brand",
      name: "Vectorbase",
      slug: "vectorbase",
    });
    resolve(getBrandByOrganizationId, {
      id: "brd_1",
      organizationId: "org_brand",
    });

    const result = await requireBrand();

    expect(result).toEqual({
      session: { id: "ses_1", activeOrganizationId: "org_1" },
      user: { id: "usr_brand", role: "user" },
      organization: {
        id: "org_brand",
        name: "Vectorbase",
        slug: "vectorbase",
      },
      brand: {
        id: "brd_1",
        organizationId: "org_brand",
        name: "Vectorbase",
      },
    });
    expect(getBrandByOrganizationId).toHaveBeenCalledWith("org_brand");
  });

  it("redirects to /login when unauthenticated", async () => {
    setSession(null);

    await expect(requireBrand()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(notFound).not.toHaveBeenCalled();
  });

  it("404s an admin", async () => {
    await expect(requireBrand()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getBrandByOrganizationId).not.toHaveBeenCalled();
  });

  it("404s a creator or user whose organization has no brand", async () => {
    setSession(session({ user: { id: "usr_creator", role: "user" } }));
    resolve(getBrandByOrganizationId, null);

    await expect(requireBrand()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);
  });
});

describe("requireCreator", () => {
  it("404s a brand user whose organization has no creator", async () => {
    setSession(session({ user: { id: "usr_brand", role: "user" } }));
    resolve(getCreatorByOrganizationId, null);

    await expect(requireCreator()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);
  });
});
