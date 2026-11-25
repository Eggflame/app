import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  deleteTeamMemberAndUser,
  getOrganizationMember,
  getOrganizationTeamMembers,
} from "@/features/team/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getOrganizationTeamMembers", () => {
  it("lists organization members with credential account presence for pending state", async () => {
    resolve(db.member.findMany, []);

    await getOrganizationTeamMembers("org_1");

    expect(db.member.findMany).toHaveBeenCalledWith({
      where: { organizationId: "org_1" },
      select: {
        id: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            accounts: {
              where: { providerId: "credential" },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  });
});

describe("getOrganizationMember", () => {
  it("loads the member organization, userId, email, role and memberships", async () => {
    resolve(db.member.findUnique, null);

    await getOrganizationMember("mem_1");

    expect(db.member.findUnique).toHaveBeenCalledWith({
      where: { id: "mem_1" },
      select: {
        id: true,
        organizationId: true,
        userId: true,
        user: {
          select: {
            email: true,
            role: true,
            members: { select: { organizationId: true } },
          },
        },
      },
    });
  });
});

describe("deleteTeamMemberAndUser", () => {
  it("deletes verifications, sessions, accounts, members and user in one transaction", async () => {
    resolve(db.verification.deleteMany, { count: 1 });
    resolve(db.session.deleteMany, { count: 1 });
    resolve(db.account.deleteMany, { count: 1 });
    resolve(db.member.deleteMany, { count: 1 });
    resolve(db.user.delete, { id: "usr_2" });

    await deleteTeamMemberAndUser("usr_2", "teammate@acme.test");

    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.verification.deleteMany).toHaveBeenCalledWith({
      where: {
        identifier: { startsWith: "magic-link:" },
        value: { contains: '"email":"teammate@acme.test"' },
      },
    });
    expect(db.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "usr_2" },
    });
    expect(db.account.deleteMany).toHaveBeenCalledWith({
      where: { userId: "usr_2" },
    });
    expect(db.member.deleteMany).toHaveBeenCalledWith({
      where: { userId: "usr_2" },
    });
    expect(db.user.delete).toHaveBeenCalledWith({
      where: { id: "usr_2" },
    });
  });

  it("skips verification cleanup when no email is supplied", async () => {
    resolve(db.session.deleteMany, { count: 0 });
    resolve(db.account.deleteMany, { count: 0 });
    resolve(db.member.deleteMany, { count: 0 });
    resolve(db.user.delete, { id: "usr_2" });

    await deleteTeamMemberAndUser("usr_2");

    expect(db.verification.deleteMany).not.toHaveBeenCalled();
    expect(db.user.delete).toHaveBeenCalledWith({
      where: { id: "usr_2" },
    });
  });
});
