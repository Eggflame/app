import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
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

import { inviteTeammateAction } from "@/features/team/actions/invite-teammate";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { loggedText, resolve } from "@/test/helpers";

function signInAsBrandMember() {
  setActor({
    role: "user",
    user: { id: "usr_maya", email: "maya@acme.test", name: "Maya" },
    session: { activeOrganizationId: "org_brand" },
    platform: null,
  });
  resolve(db.brand.findFirst, {
    id: "brd_1",
    organizationId: "org_brand",
    organization: { id: "org_brand", name: "Acme" },
  });
  resolve(db.creator.findFirst, null);
}

function signInAsCreatorMember() {
  setActor({
    role: "user",
    user: { id: "usr_sam", email: "sam@example.com", name: "Sam" },
    session: { activeOrganizationId: "org_creator" },
    platform: null,
  });
  resolve(db.brand.findFirst, null);
  resolve(db.creator.findFirst, {
    id: "crt_1",
    organizationId: "org_creator",
    organization: { id: "org_creator", name: "Sam Studio" },
  });
}

describe("inviteTeammateAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.findFirst, null);
    resolve(db.creator.findFirst, null);
    resolve(db.user.findUnique, null);
    resolve(auth.api.createUser, {
      user: { id: "usr_new", email: "teammate@acme.test" },
    });
    resolve(auth.api.addMember, { id: "mem_new" });
    resolve(auth.api.signInMagicLink, {});
  });

  it("creates user without admin headers, adds member to brand org, and sends magic link", async () => {
    signInAsBrandMember();

    const result = await inviteTeammateAction({
      email: "  Teammate@Acme.Test ",
    });

    expect(result).toEqual({ data: { userId: "usr_new" } });
    expect(db.user.findUnique).toHaveBeenCalledWith({
      where: { email: "teammate@acme.test" },
    });
    expect(auth.api.createUser).toHaveBeenCalledWith({
      body: {
        email: "teammate@acme.test",
        name: "",
        role: "user",
      },
    });
    expect(auth.api.addMember).toHaveBeenCalledWith({
      body: {
        userId: "usr_new",
        organizationId: "org_brand",
        role: "member",
      },
    });
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith({
      body: {
        email: "teammate@acme.test",
        callbackURL: "/set-password",
        errorCallbackURL: "/invitation-expired?email=teammate%40acme.test",
      },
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
    expect(loggedText(logger)).not.toContain("teammate@acme.test");
  });

  it("invites a teammate into a creator organization", async () => {
    signInAsCreatorMember();

    const result = await inviteTeammateAction({ email: "editor@studio.test" });

    expect(result).toEqual({ data: { userId: "usr_new" } });
    expect(auth.api.addMember).toHaveBeenCalledWith({
      body: {
        userId: "usr_new",
        organizationId: "org_creator",
        role: "member",
      },
    });
  });

  it("refuses signed-out users", async () => {
    setActor({ signedIn: false });

    const result = await inviteTeammateAction({ email: "teammate@acme.test" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("refuses admins", async () => {
    setActor({ role: "admin" });

    const result = await inviteTeammateAction({ email: "teammate@acme.test" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("refuses non-members", async () => {
    setActor({
      role: "user",
      user: { id: "usr_stranger", email: "stranger@example.com", name: "Pat" },
      session: { activeOrganizationId: "org_other" },
      platform: null,
    });

    const result = await inviteTeammateAction({ email: "teammate@acme.test" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });

  it("refuses an email that already has an account", async () => {
    signInAsBrandMember();
    resolve(db.user.findUnique, {
      id: "usr_existing",
      email: "teammate@acme.test",
    });

    const result = await inviteTeammateAction({ email: "teammate@acme.test" });

    expect(result).toEqual({
      serverError: "An account with this email already exists.",
    });
    expect(auth.api.createUser).not.toHaveBeenCalled();
    expect(auth.api.addMember).not.toHaveBeenCalled();
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("returns the duplicate email message when createUser reports a race duplicate", async () => {
    signInAsBrandMember();
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", {
        message: "User already exists. Use another email.",
      }),
    );

    const result = await inviteTeammateAction({ email: "teammate@acme.test" });

    expect(result).toEqual({
      serverError: "An account with this email already exists.",
    });
    expect(auth.api.addMember).not.toHaveBeenCalled();
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("cleans up the created user when adding the member fails", async () => {
    signInAsBrandMember();
    resolve(auth.api.addMember, null);
    resolve(db.session.deleteMany, { count: 0 });
    resolve(db.account.deleteMany, { count: 0 });
    resolve(db.member.deleteMany, { count: 0 });
    resolve(db.user.delete, { id: "usr_new" });

    const result = await inviteTeammateAction({ email: "teammate@acme.test" });

    expect(result).toEqual({ serverError: "Failed to add member" });
    expect(db.user.delete).toHaveBeenCalledWith({ where: { id: "usr_new" } });
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("cleans up the created user and member when the invitation link fails", async () => {
    signInAsBrandMember();
    vi.mocked(auth.api.signInMagicLink).mockRejectedValue(
      new Error("smtp down"),
    );
    resolve(db.verification.deleteMany, { count: 0 });
    resolve(db.session.deleteMany, { count: 0 });
    resolve(db.account.deleteMany, { count: 0 });
    resolve(db.member.deleteMany, { count: 1 });
    resolve(db.user.delete, { id: "usr_new" });

    const result = await inviteTeammateAction({ email: "teammate@acme.test" });

    expect(result).toEqual({ serverError: "Failed to send invitation email" });
    expect(db.member.deleteMany).toHaveBeenCalledWith({
      where: { userId: "usr_new" },
    });
    expect(db.user.delete).toHaveBeenCalledWith({ where: { id: "usr_new" } });
  });

  it("rejects an invalid email at the schema boundary", async () => {
    signInAsBrandMember();

    const result = await inviteTeammateAction({ email: "not-an-email" });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createUser).not.toHaveBeenCalled();
  });
});
