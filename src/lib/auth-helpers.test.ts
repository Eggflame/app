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

vi.mock("@/features/auth/db", () => ({
  hasPassword: vi.fn(),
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
import { hasPassword } from "@/features/auth/db";
import { auth } from "@/lib/auth";
import {
  getActiveOrganization,
  isAuthenticated,
  requireAdmin,
  requireAuth,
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth.api.getSession).mockResolvedValue(session() as never);
  vi.mocked(auth.api.getFullOrganization).mockResolvedValue(ORG as never);
  vi.mocked(hasPassword).mockResolvedValue(true);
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
    vi.mocked(auth.api.getSession).mockResolvedValue(null as never);
    expect(await isAuthenticated()).toBeNull();
  });
});

describe("getActiveOrganization", () => {
  it("returns null when unauthenticated without fetching the organization", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null as never);

    expect(await getActiveOrganization()).toBeNull();
    expect(auth.api.getFullOrganization).not.toHaveBeenCalled();
  });

  it("returns null when the session has no active organization id", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({
        session: { id: "ses_1", activeOrganizationId: null },
      }) as never,
    );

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
    vi.mocked(auth.api.getFullOrganization).mockResolvedValue(null as never);
    expect(await getActiveOrganization()).toBeNull();
  });
});

describe("setActiveOrganization", () => {
  it("activates the first listed organization", async () => {
    vi.mocked(auth.api.listOrganizations).mockResolvedValue([
      { id: "org_a", slug: "a" },
      { id: "org_b", slug: "b" },
    ] as never);
    vi.mocked(auth.api.setActiveOrganization).mockResolvedValue({
      id: "org_a",
    } as never);

    expect(await setActiveOrganization()).toEqual({ id: "org_a" });
    expect(auth.api.setActiveOrganization).toHaveBeenCalledWith({
      body: { organizationId: "org_a", organizationSlug: "a" },
      headers: expect.any(Headers),
    });
  });

  it("throws when the user has no organizations", async () => {
    vi.mocked(auth.api.listOrganizations).mockResolvedValue([] as never);

    await expect(setActiveOrganization()).rejects.toThrow(
      "No organizations found",
    );
    expect(auth.api.setActiveOrganization).not.toHaveBeenCalled();
  });

  it("coalesces an undefined API result to null", async () => {
    vi.mocked(auth.api.listOrganizations).mockResolvedValue([
      { id: "org_a", slug: "a" },
    ] as never);
    vi.mocked(auth.api.setActiveOrganization).mockResolvedValue(
      undefined as never,
    );

    expect(await setActiveOrganization()).toBeNull();
  });
});

describe("requireAuth", () => {
  it("redirects to /login when unauthenticated", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null as never);

    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(redirect).toHaveBeenCalledWith("/login");
  });

  it("redirects a non-admin without a password to /set-password", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({ user: { id: "usr_2", role: "member" } }) as never,
    );
    vi.mocked(hasPassword).mockResolvedValue(false);

    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT:/set-password");
    expect(hasPassword).toHaveBeenCalledWith("usr_2");
  });

  it("skips the password check entirely for admins", async () => {
    await requireAuth();
    expect(hasPassword).not.toHaveBeenCalled();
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
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({ user: { id: "usr_2", role: "member" } }) as never,
    );

    const result = await requireAuth();

    expect(result.user).toEqual({ id: "usr_2", role: "member" });
    expect(result.organization).toEqual(ORG);
  });

  it("falls back to activating the first organization when none is active", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({
        session: { id: "ses_1", activeOrganizationId: null },
      }) as never,
    );
    vi.mocked(auth.api.listOrganizations).mockResolvedValue([
      { id: "org_9", slug: "nine" },
    ] as never);
    vi.mocked(auth.api.setActiveOrganization).mockResolvedValue({
      id: "org_9",
    } as never);

    const result = await requireAuth();

    expect(result.organization).toEqual({ id: "org_9" });
    expect(auth.api.setActiveOrganization).toHaveBeenCalledWith({
      body: { organizationId: "org_9", organizationSlug: "nine" },
      headers: expect.any(Headers),
    });
  });

  it("redirects to /login when the fallback activation returns nothing", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({
        session: { id: "ses_1", activeOrganizationId: null },
      }) as never,
    );
    vi.mocked(auth.api.listOrganizations).mockResolvedValue([
      { id: "org_9", slug: "nine" },
    ] as never);
    vi.mocked(auth.api.setActiveOrganization).mockResolvedValue(
      undefined as never,
    );

    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("propagates the raw error (no redirect) when the user has zero organizations", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({
        session: { id: "ses_1", activeOrganizationId: null },
      }) as never,
    );
    vi.mocked(auth.api.listOrganizations).mockResolvedValue([] as never);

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
    vi.mocked(auth.api.getSession).mockResolvedValue(null as never);

    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(notFound).not.toHaveBeenCalled();
  });

  it("404s a non-admin with a password", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({ user: { id: "usr_2", role: "member" } }) as never,
    );

    await expect(requireAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("redirects a non-admin without a password to /set-password before the 404", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(
      session({ user: { id: "usr_2", role: "member" } }) as never,
    );
    vi.mocked(hasPassword).mockResolvedValue(false);

    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/set-password");
    expect(notFound).not.toHaveBeenCalled();
  });
});
