import { describe, expect, it } from "vitest";
import { inviteTeammateAction } from "@/features/team/actions/invite-teammate";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { captureLogs } from "../logs";
import { signInAsMember } from "../members";
import { invitationLinks } from "./scenario";

const EMAIL = "teammate@acme.test";

async function invitedMembers(organizationId: string) {
  const members = await prisma.member.findMany({
    where: { organizationId, user: { email: EMAIL } },
    select: { role: true, user: { select: { name: true, role: true } } },
  });
  return members;
}

describe("inviteTeammateAction", () => {
  it("adds a pending member to the brand and sends an invitation link", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);
    const logged = captureLogs();

    const result = await inviteTeammateAction({
      email: "  Teammate@Acme.Test ",
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: EMAIL },
      include: { accounts: true },
    });
    expect(result).toEqual({ data: { userId: user.id } });
    expect(user).toMatchObject({ name: "", role: "user", accounts: [] });
    expect(await invitedMembers(brand.organizationId)).toEqual([
      { role: "member", user: { name: "", role: "user" } },
    ]);
    expect(await invitationLinks(EMAIL)).toBe(1);
    expect(logged()).not.toContain(EMAIL);
  });

  it("adds a pending member to a creator organization", async () => {
    const creator = await seedCreator();
    await signInAsMember(creator.organizationId);

    await inviteTeammateAction({ email: EMAIL });

    expect(await invitedMembers(creator.organizationId)).toHaveLength(1);
    expect(await invitationLinks(EMAIL)).toBe(1);
  });

  it("refuses an email that already has an account", async () => {
    const brand = await seedBrand();
    const other = await seedBrand();
    const existing = await signInAsMember(other.organizationId);
    await signInAsMember(brand.organizationId);

    const result = await inviteTeammateAction({ email: existing.email });

    expect(result).toEqual({
      serverError: "An account with this email already exists.",
    });
    expect(
      await prisma.member.count({
        where: { organizationId: brand.organizationId },
      }),
    ).toBe(1);
    expect(await invitationLinks(existing.email)).toBe(0);
  });

  it("removes the new user again when the organization is full", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);
    const fillers = Array.from({ length: 99 }, (_, index) => ({
      email: `filler-${index}@acme.test`,
      name: "Filler",
      emailVerified: true,
      role: "user",
    }));
    await prisma.user.createMany({ data: fillers });
    const users = await prisma.user.findMany({
      where: { email: { startsWith: "filler-" } },
      select: { id: true },
    });
    await prisma.member.createMany({
      data: users.map(({ id }) => ({
        organizationId: brand.organizationId,
        userId: id,
        role: "member",
        createdAt: new Date(),
      })),
    });

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result?.serverError).toEqual(expect.any(String));
    expect(result?.serverError).not.toBe("Failed to invite teammate");
    expect(await prisma.user.count({ where: { email: EMAIL } })).toBe(0);
    expect(await invitationLinks(EMAIL)).toBe(0);
  });

  it("refuses signed-out users", async () => {
    setActor({ signedIn: false });

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await prisma.user.count({ where: { email: EMAIL } })).toBe(0);
  });

  it("refuses admins", async () => {
    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await prisma.user.count({ where: { email: EMAIL } })).toBe(0);
  });

  it("refuses users outside a brand or creator organization", async () => {
    setActor({ role: "user" });

    const result = await inviteTeammateAction({ email: EMAIL });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await prisma.user.count({ where: { email: EMAIL } })).toBe(0);
  });

  it("rejects an invalid email", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await inviteTeammateAction({ email: "not-an-email" });

    expect(result).toHaveProperty("validationErrors");
  });
});
