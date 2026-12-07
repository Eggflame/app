import { APIError } from "better-auth/api";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      createUser: vi.fn(),
      createOrganization: vi.fn(),
      signInMagicLink: vi.fn(),
    },
  },
}));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { adminAddCreatorAction } from "@/features/creators/actions/admin-add-creator";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { loggedText, resolve } from "@/test/helpers";

const email = "jo@devletters.io";

describe("adminAddCreatorAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.organization.findUnique, null);
    resolve(auth.api.createUser, { user: { id: "usr_1", email } });
    resolve(auth.api.createOrganization, {
      id: "org_1",
      slug: "jo-devletters-io",
    });
    resolve(db.creator.create, { id: "crt_1" });
    resolve(auth.api.signInMagicLink, {});
  });

  it("creates the owner, an organization named after the email and a bare creator", async () => {
    await adminAddCreatorAction({ email });

    expect(redirect).toHaveBeenCalledWith("/admin/creators/org_1");
    expect(auth.api.createUser).toHaveBeenCalledWith({
      body: { email, name: email, role: "user" },
      headers: expect.any(Headers),
    });
    expect(auth.api.createOrganization).toHaveBeenCalledWith({
      body: { name: email, slug: "jo-devletters-io", userId: "usr_1" },
    });
    expect(db.creator.create).toHaveBeenCalledWith({
      data: { organizationId: "org_1" },
    });
    expect(loggedText(logger)).not.toContain(email);
  });

  it("shortens a long email to fit the organization name limit", async () => {
    const long = `${"a".repeat(64)}@${"b".repeat(60)}.io`;

    await adminAddCreatorAction({ email: long });

    expect(auth.api.createOrganization).toHaveBeenCalledWith({
      body: expect.objectContaining({ name: long.slice(0, 120) }),
    });
  });

  it("sends the invitation magic link with the expired-invitation error redirect", async () => {
    await adminAddCreatorAction({ email });

    expect(auth.api.signInMagicLink).toHaveBeenCalledWith({
      body: {
        email,
        callbackURL: "/set-password",
        errorCallbackURL: "/invitation-expired?email=jo%40devletters.io",
      },
      headers: expect.any(Headers),
    });
  });

  it("suffixes the slug when the email slug is taken", async () => {
    vi.mocked(db.organization.findUnique)
      .mockResolvedValueOnce({ id: "org_0" } as never)
      .mockResolvedValueOnce(null);

    await adminAddCreatorAction({ email });

    expect(auth.api.createOrganization).toHaveBeenCalledWith({
      body: expect.objectContaining({ slug: "jo-devletters-io-2" }),
    });
  });

  it("rejects a duplicate email inline and creates nothing", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "User already exists" }),
    );

    const result = await adminAddCreatorAction({ email });

    expect(result.validationErrors).toEqual({
      email: { _errors: ["An account with this email already exists."] },
    });
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
    expect(db.creator.create).not.toHaveBeenCalled();
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await adminAddCreatorAction({ email: "not-an-email" });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });
});
