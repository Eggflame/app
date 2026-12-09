import { describe, expect, it } from "vitest";
import { inviteTeammateAction } from "@/features/team/actions/invite-teammate";
import { removeTeammateAction } from "@/features/team/actions/remove-teammate";
import { getOrganizationTeamMembers } from "@/features/team/db";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { signInAsAdmin, signInAsMember } from "../members";
import { forgetSessions } from "../session";
import { invitationLinks } from "./scenario";

async function memberIdOf(userId: string, organizationId: string) {
  const member = await prisma.member.findFirstOrThrow({
    where: { userId, organizationId },
  });
  return member.id;
}

async function userExists(userId: string) {
  return (await prisma.user.count({ where: { id: userId } })) === 1;
}

async function traces(userId: string) {
  const now = new Date();
  await prisma.session.create({
    data: {
      userId,
      token: `session-${userId}`,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: now,
      updatedAt: now,
    },
  });
  await prisma.account.create({
    data: {
      userId,
      accountId: userId,
      providerId: "credential",
      password: "hashed",
      createdAt: now,
      updatedAt: now,
    },
  });
}

async function invitedTeammate(email = "teammate@acme.test") {
  const result = await inviteTeammateAction({ email });
  const userId = result?.data?.userId;
  if (!userId) throw new Error("The teammate was not invited");
  return { userId, email };
}

describe("removeTeammateAction", () => {
  it("removes an invited teammate with every trace of their account", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);
    const teammate = await invitedTeammate();
    const other = await invitedTeammate("other@acme.test");
    for (const person of [teammate, other]) {
      await traces(person.userId);
    }

    const result = await removeTeammateAction({
      memberId: await memberIdOf(teammate.userId, brand.organizationId),
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await userExists(teammate.userId)).toBe(false);
    expect(
      await prisma.member.count({ where: { userId: teammate.userId } }),
    ).toBe(0);
    expect(
      await prisma.session.count({ where: { userId: teammate.userId } }),
    ).toBe(0);
    expect(
      await prisma.account.count({ where: { userId: teammate.userId } }),
    ).toBe(0);
    expect(await invitationLinks(teammate.email)).toBe(0);
    expect(await userExists(other.userId)).toBe(true);
    expect(await invitationLinks(other.email)).toBe(1);
    expect(await prisma.member.count({ where: { userId: other.userId } })).toBe(
      1,
    );
    expect(
      await prisma.session.count({ where: { userId: other.userId } }),
    ).toBe(1);
    expect(
      await prisma.account.count({ where: { userId: other.userId } }),
    ).toBe(1);
  });

  it("removes a teammate of a creator organization", async () => {
    const creator = await seedCreator();
    await signInAsMember(creator.organizationId);
    const teammate = await invitedTeammate();

    const result = await removeTeammateAction({
      memberId: await memberIdOf(teammate.userId, creator.organizationId),
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await userExists(teammate.userId)).toBe(false);
  });

  it("refuses to remove yourself", async () => {
    const brand = await seedBrand();
    const me = await signInAsMember(brand.organizationId);

    const result = await removeTeammateAction({
      memberId: await memberIdOf(me.userId, brand.organizationId),
    });

    expect(result).toEqual({ serverError: "You cannot remove yourself" });
    expect(await userExists(me.userId)).toBe(true);
  });

  it("refuses to remove an Eggflame admin who is a member here", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);
    const teammate = await invitedTeammate();
    await prisma.user.update({
      where: { id: teammate.userId },
      data: { role: "admin" },
    });

    const result = await removeTeammateAction({
      memberId: await memberIdOf(teammate.userId, brand.organizationId),
    });

    expect(result).toEqual({
      serverError: "Ask Eggflame to remove this member",
    });
    expect(await userExists(teammate.userId)).toBe(true);
  });

  it("refuses to remove a user who also belongs to another organization", async () => {
    const brand = await seedBrand();
    const other = await seedCreator();
    await signInAsMember(brand.organizationId);
    const teammate = await invitedTeammate();
    await prisma.member.create({
      data: {
        organizationId: other.organizationId,
        userId: teammate.userId,
        role: "member",
        createdAt: new Date(),
      },
    });

    const result = await removeTeammateAction({
      memberId: await memberIdOf(teammate.userId, brand.organizationId),
    });

    expect(result).toEqual({
      serverError: "Ask Eggflame to remove this member",
    });
    expect(await userExists(teammate.userId)).toBe(true);
  });

  it("refuses to remove a member of another organization", async () => {
    const other = await seedBrand();
    const stranger = await signInAsMember(other.organizationId, "member");
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await removeTeammateAction({
      memberId: await memberIdOf(stranger.userId, other.organizationId),
    });

    expect(result).toEqual({ serverError: "Member not found" });
    expect(await userExists(stranger.userId)).toBe(true);
  });

  it("refuses to remove a missing member", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await removeTeammateAction({
      memberId: "000000000000000000000000",
    });

    expect(result).toEqual({ serverError: "Member not found" });
  });

  it("rejects an empty member id", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await removeTeammateAction({ memberId: "" });

    expect(result).toHaveProperty("validationErrors");
  });

  describe.each([
    ["a signed-out visitor", () => setActor({ signedIn: false })],
    ["an admin", signInAsAdmin],
    [
      "a user outside the organization",
      () => {
        forgetSessions();
        setActor({ role: "user" });
      },
    ],
  ])("as %s", (_, signIn) => {
    it("refuses to remove anyone", async () => {
      const brand = await seedBrand();
      await signInAsMember(brand.organizationId);
      const teammate = await invitedTeammate();
      const memberId = await memberIdOf(teammate.userId, brand.organizationId);
      signIn();

      const result = await removeTeammateAction({ memberId });

      expect(result).toEqual({ serverError: "Unauthorized" });
      expect(await userExists(teammate.userId)).toBe(true);
    });
  });
});

describe("getOrganizationTeamMembers", () => {
  it("lists the members oldest first with only their password accounts", async () => {
    const brand = await seedBrand();
    const owner = await signInAsMember(brand.organizationId);
    const teammate = await invitedTeammate();
    await prisma.account.create({
      data: {
        userId: teammate.userId,
        accountId: teammate.userId,
        providerId: "google",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    await prisma.member.updateMany({
      where: { userId: owner.userId },
      data: { createdAt: new Date(Date.now() + 60_000) },
    });
    const ownerAccount = await prisma.account.findFirstOrThrow({
      where: { userId: owner.userId, providerId: "credential" },
    });

    const members = await getOrganizationTeamMembers(brand.organizationId);

    expect(members).toEqual([
      {
        id: await memberIdOf(teammate.userId, brand.organizationId),
        createdAt: expect.any(Date),
        user: {
          id: teammate.userId,
          name: "",
          email: teammate.email,
          accounts: [],
        },
      },
      {
        id: await memberIdOf(owner.userId, brand.organizationId),
        createdAt: expect.any(Date),
        user: {
          id: owner.userId,
          name: owner.name,
          email: owner.email,
          accounts: [{ id: ownerAccount.id }],
        },
      },
    ]);
  });
});
