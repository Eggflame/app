import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { removeTeammateAction } from "@/features/team/actions/remove-teammate";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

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

describe("removeTeammateAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.findFirst, null);
    resolve(db.creator.findFirst, null);
    resolve(db.member.findUnique, null);
    resolve(db.verification.deleteMany, { count: 0 });
    resolve(db.session.deleteMany, { count: 1 });
    resolve(db.account.deleteMany, { count: 1 });
    resolve(db.member.deleteMany, { count: 1 });
    resolve(db.user.delete, { id: "usr_lena" });
  });

  it("removes a teammate in the same brand organization", async () => {
    signInAsBrandMember();
    resolve(db.member.findUnique, {
      id: "mem_lena",
      organizationId: "org_brand",
      userId: "usr_lena",
      user: {
        email: "lena@acme.test",
        role: "user",
        members: [{ organizationId: "org_brand" }],
      },
    });

    const result = await removeTeammateAction({ memberId: "mem_lena" });

    expect(result).toEqual({ data: { success: true } });
    expect(db.verification.deleteMany).toHaveBeenCalledWith({
      where: {
        identifier: { startsWith: "magic-link:" },
        value: { contains: '"email":"lena@acme.test"' },
      },
    });
    expect(db.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "usr_lena" },
    });
    expect(db.account.deleteMany).toHaveBeenCalledWith({
      where: { userId: "usr_lena" },
    });
    expect(db.member.deleteMany).toHaveBeenCalledWith({
      where: { userId: "usr_lena" },
    });
    expect(db.user.delete).toHaveBeenCalledWith({
      where: { id: "usr_lena" },
    });
  });

  it("removes a teammate in the same creator organization", async () => {
    signInAsCreatorMember();
    resolve(db.member.findUnique, {
      id: "mem_editor",
      organizationId: "org_creator",
      userId: "usr_editor",
      user: {
        email: "editor@studio.test",
        role: "user",
        members: [{ organizationId: "org_creator" }],
      },
    });

    const result = await removeTeammateAction({ memberId: "mem_editor" });

    expect(result).toEqual({ data: { success: true } });
    expect(db.user.delete).toHaveBeenCalledWith({
      where: { id: "usr_editor" },
    });
  });

  it("refuses signed-out users", async () => {
    setActor({ signedIn: false });

    const result = await removeTeammateAction({ memberId: "mem_lena" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("refuses admins", async () => {
    setActor({ role: "admin" });

    const result = await removeTeammateAction({ memberId: "mem_lena" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("refuses non-members", async () => {
    setActor({
      role: "user",
      user: { id: "usr_stranger", email: "stranger@example.com", name: "Pat" },
      session: { activeOrganizationId: "org_other" },
      platform: null,
    });

    const result = await removeTeammateAction({ memberId: "mem_lena" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("refuses self-removal", async () => {
    signInAsBrandMember();
    resolve(db.member.findUnique, {
      id: "mem_maya",
      organizationId: "org_brand",
      userId: "usr_maya",
      user: {
        email: "maya@acme.test",
        role: "user",
        members: [{ organizationId: "org_brand" }],
      },
    });

    const result = await removeTeammateAction({ memberId: "mem_maya" });

    expect(result).toEqual({ serverError: "You cannot remove yourself" });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("refuses removing an Eggflame admin who is a member here", async () => {
    signInAsBrandMember();
    resolve(db.member.findUnique, {
      id: "mem_admin",
      organizationId: "org_brand",
      userId: "usr_admin",
      user: {
        email: "admin@eggflame.test",
        role: "admin",
        members: [{ organizationId: "org_brand" }],
      },
    });

    const result = await removeTeammateAction({ memberId: "mem_admin" });

    expect(result).toEqual({
      serverError: "Ask Eggflame to remove this member",
    });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("refuses removing a user who also belongs to another organization", async () => {
    signInAsBrandMember();
    resolve(db.member.findUnique, {
      id: "mem_shared",
      organizationId: "org_brand",
      userId: "usr_shared",
      user: {
        email: "shared@acme.test",
        role: "user",
        members: [
          { organizationId: "org_brand" },
          { organizationId: "org_creator" },
        ],
      },
    });

    const result = await removeTeammateAction({ memberId: "mem_shared" });

    expect(result).toEqual({
      serverError: "Ask Eggflame to remove this member",
    });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("refuses removing a member of another organization", async () => {
    signInAsBrandMember();
    resolve(db.member.findUnique, {
      id: "mem_other",
      organizationId: "org_other_brand",
      userId: "usr_other",
      user: {
        email: "other@rival.test",
        role: "user",
        members: [{ organizationId: "org_other_brand" }],
      },
    });

    const result = await removeTeammateAction({ memberId: "mem_other" });

    expect(result).toEqual({ serverError: "Member not found" });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("refuses removing a missing member", async () => {
    signInAsBrandMember();
    resolve(db.member.findUnique, null);

    const result = await removeTeammateAction({ memberId: "mem_missing" });

    expect(result).toEqual({ serverError: "Member not found" });
    expect(db.user.delete).not.toHaveBeenCalled();
  });

  it("rejects an empty memberId at the schema boundary", async () => {
    signInAsBrandMember();

    const result = await removeTeammateAction({ memberId: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(db.member.findUnique).not.toHaveBeenCalled();
  });

  it("masks an unknown database error", async () => {
    signInAsBrandMember();
    resolve(db.member.findUnique, {
      id: "mem_lena",
      organizationId: "org_brand",
      userId: "usr_lena",
      user: {
        email: "lena@acme.test",
        role: "user",
        members: [{ organizationId: "org_brand" }],
      },
    });
    vi.mocked(db.$transaction).mockRejectedValueOnce(new Error("db down"));

    const result = await removeTeammateAction({ memberId: "mem_lena" });

    expect(result).toEqual({ serverError: "Failed to remove member" });
    expect(logger.error).toHaveBeenCalled();
  });
});
