import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/lib/organization", () => ({
  getBrandForMember: vi.fn(async () => ({
    organization: { id: "org_brand", name: "Acme" },
  })),
  getCreatorForMember: vi.fn(async () => null),
}));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: { createUser: vi.fn(), addMember: vi.fn(), signInMagicLink: vi.fn() },
  },
}));
vi.mock("@/features/auth/db", () => ({ getUserByEmail: vi.fn() }));
vi.mock("@/features/team/db", () => ({ deleteTeamMemberAndUser: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

import { inviteTeammateAction } from "@/features/team/actions/invite-teammate";
import { deleteTeamMemberAndUser } from "@/features/team/db";
import { auth } from "@/lib/auth";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const EMAIL = "teammate@acme.test";

describe("inviteTeammateAction when Better Auth fails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActor({ role: "user", platform: null });
    resolve(auth.api.createUser, { user: { id: "usr_new" } });
    resolve(auth.api.addMember, { id: "mem_new" });
    resolve(auth.api.signInMagicLink, {});
    resolve(deleteTeamMemberAndUser, undefined);
  });

  it.each([
    "User already exists. Use another email.",
    "Duplicate key on email",
  ])(
    "reports a duplicate that createUser finds in a race: %s",
    async (message) => {
      vi.mocked(auth.api.createUser).mockRejectedValue(
        new APIError("BAD_REQUEST", { message }),
      );

      const result = await inviteTeammateAction({ email: EMAIL });

      expect(result).toEqual({
        serverError: "An account with this email already exists.",
      });
      expect(auth.api.addMember).not.toHaveBeenCalled();
    },
  );

  it("surfaces another createUser refusal", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Email is blocked" }),
    );

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Email is blocked" });
  });

  it("masks an unknown createUser failure", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(new Error("db down"));

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Failed to invite teammate" });
  });

  it("fails when createUser returns no user", async () => {
    resolve(auth.api.createUser, { user: null });

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Failed to create user" });
    expect(auth.api.addMember).not.toHaveBeenCalled();
  });

  it("removes the new user when addMember returns nothing", async () => {
    resolve(auth.api.addMember, null);

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Failed to add member" });
    expect(deleteTeamMemberAndUser).toHaveBeenCalledWith("usr_new");
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("masks an unknown addMember failure and still cleans up", async () => {
    vi.mocked(auth.api.addMember).mockRejectedValue(new Error("db down"));
    vi.mocked(deleteTeamMemberAndUser).mockRejectedValue(new Error("db down"));

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Failed to invite teammate" });
    expect(deleteTeamMemberAndUser).toHaveBeenCalledWith("usr_new");
  });

  it("removes the new user and their link when the invitation fails", async () => {
    vi.mocked(auth.api.signInMagicLink).mockRejectedValue(
      new Error("smtp down"),
    );

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Failed to send invitation email" });
    expect(deleteTeamMemberAndUser).toHaveBeenCalledWith("usr_new", EMAIL);
  });

  it("surfaces a refused invitation link", async () => {
    vi.mocked(auth.api.signInMagicLink).mockRejectedValue(
      new APIError("TOO_MANY_REQUESTS", { message: "Slow down" }),
    );

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Slow down" });
  });
});
