import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn() } },
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import {
  ActionError,
  adminActionClient,
  adminContextClient,
  organizationActionClient,
} from "@/lib/safe-action";
import { resolve } from "@/test/helpers";

function setSession(overrides?: {
  role?: string;
  activeOrganizationId?: string | null;
}) {
  resolve(auth.api.getSession, {
    user: {
      id: "usr_1",
      email: "member@example.com",
      name: "Member",
      role: overrides?.role ?? "user",
    },
    session: {
      id: "ses_1",
      activeOrganizationId:
        overrides?.activeOrganizationId === undefined
          ? "org_1"
          : overrides.activeOrganizationId,
    },
  });
}

describe("organizationActionClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.findFirst, null);
    resolve(db.creator.findFirst, null);
  });

  it("refuses signed-out callers", async () => {
    resolve(auth.api.getSession, null);
    const handler = vi.fn();
    const action = organizationActionClient.action(handler);

    const result = await action();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(handler).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses admin callers without querying organizations", async () => {
    setSession({ role: "admin" });
    const handler = vi.fn();
    const action = organizationActionClient.action(handler);

    const result = await action();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.brand.findFirst).not.toHaveBeenCalled();
    expect(db.creator.findFirst).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses callers who belong to neither a brand nor a creator", async () => {
    setSession();
    const handler = vi.fn();
    const action = organizationActionClient.action(handler);

    const result = await action();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(handler).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("passes brand members through with brand context and revalidates /brand", async () => {
    setSession({ activeOrganizationId: "org_brand" });
    resolve(db.brand.findFirst, {
      id: "brd_1",
      organizationId: "org_brand",
      organization: { id: "org_brand", name: "Acme" },
    });

    const action = organizationActionClient.action(async ({ ctx }) => ({
      organization: ctx.organization,
      kind: ctx.kind,
    }));

    const result = await action();

    expect(result).toEqual({
      data: {
        organization: { id: "org_brand", name: "Acme" },
        kind: "brand",
      },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/brand", "layout");
  });

  it("passes creator members through with creator context and revalidates /creator", async () => {
    setSession({ activeOrganizationId: "org_creator" });
    resolve(db.creator.findFirst, {
      id: "crt_1",
      organizationId: "org_creator",
      organization: { id: "org_creator", name: "Sam Studio" },
    });

    const action = organizationActionClient.action(async ({ ctx }) => ({
      organization: ctx.organization,
      kind: ctx.kind,
    }));

    const result = await action();

    expect(result).toEqual({
      data: {
        organization: { id: "org_creator", name: "Sam Studio" },
        kind: "creator",
      },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/creator", "layout");
  });

  it("does not revalidate when the handler throws ActionError", async () => {
    setSession({ activeOrganizationId: "org_brand" });
    resolve(db.brand.findFirst, {
      id: "brd_1",
      organizationId: "org_brand",
      organization: { id: "org_brand", name: "Acme" },
    });

    const action = organizationActionClient.action(async () => {
      throw new ActionError("Nope");
    });

    const result = await action();

    expect(result).toEqual({ serverError: "Nope" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("admin clients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.platform.findUnique, { id: "plt_1" });
  });

  it("refuses non-admin callers", async () => {
    setSession();
    const handler = vi.fn();

    const result = await adminContextClient.action(handler)();

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("adminContextClient passes the platform through and does not revalidate", async () => {
    setSession({ role: "admin" });

    const result = await adminContextClient.action(async ({ ctx }) => ({
      platform: ctx.platform,
    }))();

    expect(result).toEqual({ data: { platform: { id: "plt_1" } } });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("adminActionClient revalidates /admin on success", async () => {
    setSession({ role: "admin" });

    const result = await adminActionClient.action(async () => "ok")();

    expect(result).toEqual({ data: "ok" });
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });
});
