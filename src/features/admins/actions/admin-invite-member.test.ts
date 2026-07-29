import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      createUser: vi.fn(),
      addMember: vi.fn(),
      signInMagicLink: vi.fn(),
    },
  },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger");

import { adminInviteMemberAction } from "@/features/admins/actions/admin-invite-member";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

const VALID_INPUT = {
  organizationId: "org_1",
  email: "new@brand.test",
  name: "New Member",
  role: "member" as const,
};

describe("adminInviteMemberAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.createUser, {
      user: { id: "usr_1", email: "new@brand.test" },
    });
    resolve(auth.api.addMember, { id: "mbr_1" });
    resolve(auth.api.signInMagicLink, {});
  });

  it("creates the user, adds the member, and sends a magic link by default", async () => {
    const result = await adminInviteMemberAction(VALID_INPUT);

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.createUser).toHaveBeenCalledWith({
      body: { email: "new@brand.test", name: "New Member", role: "user" },
      headers: expect.any(Headers),
    });
    expect(auth.api.addMember).toHaveBeenCalledWith({
      body: { userId: "usr_1", organizationId: "org_1", role: "member" },
      headers: expect.any(Headers),
    });
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith({
      body: { email: "new@brand.test", callbackURL: "/set-password" },
      headers: expect.any(Headers),
    });
    const userOrder = vi.mocked(auth.api.createUser).mock
      .invocationCallOrder[0];
    const memberOrder = vi.mocked(auth.api.addMember).mock
      .invocationCallOrder[0];
    const linkOrder = vi.mocked(auth.api.signInMagicLink).mock
      .invocationCallOrder[0];
    expect(userOrder).toBeLessThan(memberOrder);
    expect(memberOrder).toBeLessThan(linkOrder);
  });

  it("skips the magic link when sendInvite is false", async () => {
    const result = await adminInviteMemberAction({
      ...VALID_INPUT,
      sendInvite: false,
    });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("passes an admin userRole through to user creation", async () => {
    await adminInviteMemberAction({ ...VALID_INPUT, userRole: "admin" });

    expect(auth.api.createUser).toHaveBeenCalledWith({
      body: { email: "new@brand.test", name: "New Member", role: "admin" },
      headers: expect.any(Headers),
    });
  });

  it("fails when user creation returns no user", async () => {
    resolve(auth.api.createUser, {});

    const result = await adminInviteMemberAction(VALID_INPUT);

    expect(result?.serverError).toBe("Failed to create user");
    expect(auth.api.addMember).not.toHaveBeenCalled();
  });

  it("fails when adding the member returns nothing", async () => {
    resolve(auth.api.addMember, null);

    const result = await adminInviteMemberAction(VALID_INPUT);

    expect(result?.serverError).toBe("Failed to add member");
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("surfaces a raw Better Auth APIError message to the caller", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "User already exists" }),
    );

    const result = await adminInviteMemberAction(VALID_INPUT);

    expect(result?.serverError).toBe("User already exists");
    expect(logger.error).toHaveBeenCalled();
  });

  it("hides an unknown error behind a generic message", async () => {
    vi.mocked(auth.api.signInMagicLink).mockRejectedValue(
      new Error("SMTP down"),
    );

    const result = await adminInviteMemberAction(VALID_INPUT);

    expect(result?.serverError).toBe("Failed to invite member");
    expect(logger.error).toHaveBeenCalled();
  });

  it("rejects an invalid email at the schema boundary", async () => {
    const result = await adminInviteMemberAction({
      ...VALID_INPUT,
      email: "not-an-email",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("rejects an organization role outside member/owner", async () => {
    const result = await adminInviteMemberAction({
      ...VALID_INPUT,
      role: "admin" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("rejects an empty name", async () => {
    const result = await adminInviteMemberAction({ ...VALID_INPUT, name: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });
});
