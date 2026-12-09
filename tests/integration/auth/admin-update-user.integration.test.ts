import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { adminUpdateUserAction } from "@/features/auth/actions/admin-update-user";
import { auth } from "@/lib/auth";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import {
  seedBrand,
  seedCreator,
  seedCreatorOwner,
  seedOrganizationMember,
} from "../../helpers/seed";
import { captureLogs } from "../logs";
import { invitationLinks } from "../team/scenario";

const NEW_EMAIL = "new@example.com";
const LONG_EMAIL = `${"a".repeat(64)}@${"b".repeat(60)}.io`;

/** A creator invited by email: their organization is still named after it. */
async function invitedCreator(
  options: { email?: string; hasPassword?: boolean } = {},
) {
  const creator = await seedCreator();
  const owner = await seedCreatorOwner(creator.organizationId, {
    hasPassword: options.hasPassword,
  });
  const email = options.email ?? owner.email;
  await prisma.user.update({
    where: { id: owner.userId },
    data: { email, name: email },
  });
  await prisma.organization.update({
    where: { id: creator.organizationId },
    data: { name: email.slice(0, 120) },
  });
  return { ...creator, userId: owner.userId, email };
}

async function user(userId: string) {
  const { name, email } = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
  });
  return { name, email };
}

async function organizationName(id: string) {
  return (await prisma.organization.findUniqueOrThrow({ where: { id } })).name;
}

async function requestPasswordReset(email: string) {
  await auth.api.requestPasswordReset({
    body: { email, redirectTo: "/reset-password" },
  });
}

async function resetLinks(userId: string) {
  return await prisma.verification.count({
    where: { value: userId, identifier: { startsWith: "reset-password:" } },
  });
}

describe("adminUpdateUserAction", () => {
  it("only renames the user when the email is unchanged", async () => {
    const creator = await invitedCreator();
    await requestPasswordReset(creator.email);

    const result = await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: creator.email.toUpperCase(),
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await user(creator.userId)).toEqual({
      name: "Renamed User",
      email: creator.email,
    });
    expect(await organizationName(creator.organizationId)).toBe(creator.email);
    expect(await resetLinks(creator.userId)).toBe(1);
    expect(await invitationLinks(creator.email)).toBe(0);
  });

  it("stores the new email lowercased and renames the organization named after the old one", async () => {
    const creator = await invitedCreator();

    const result = await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: "New@Example.com",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await user(creator.userId)).toEqual({
      name: "Renamed User",
      email: NEW_EMAIL,
    });
    expect(await organizationName(creator.organizationId)).toBe(NEW_EMAIL);
  });

  it("keeps the name an admin gave the organization", async () => {
    const creator = await invitedCreator();
    await prisma.organization.update({
      where: { id: creator.organizationId },
      data: { name: "Sam Studio" },
    });

    await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(await organizationName(creator.organizationId)).toBe("Sam Studio");
  });

  it("renames only the organizations the user owns", async () => {
    const creator = await invitedCreator();
    const brand = await seedBrand({ name: creator.email });
    await prisma.member.create({
      data: {
        organizationId: brand.organizationId,
        userId: creator.userId,
        role: "member",
        createdAt: new Date(),
      },
    });
    const stranger = await seedCreator({ name: creator.email });
    await seedOrganizationMember(stranger.organizationId, "owner");

    await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(await organizationName(creator.organizationId)).toBe(NEW_EMAIL);
    expect(await organizationName(brand.organizationId)).toBe(creator.email);
    expect(await organizationName(stranger.organizationId)).toBe(creator.email);
  });

  it("renames the organization within the name limit", async () => {
    const creator = await invitedCreator();

    await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: LONG_EMAIL,
    });

    expect(await organizationName(creator.organizationId)).toBe(
      LONG_EMAIL.slice(0, 120),
    );
  });

  it("finds the organization of a user whose old email exceeds the limit", async () => {
    const creator = await invitedCreator({ email: LONG_EMAIL });

    await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(await organizationName(creator.organizationId)).toBe(NEW_EMAIL);
  });

  it("carries the placeholder name along when it is still the old email", async () => {
    const creator = await invitedCreator();

    await adminUpdateUserAction({
      userId: creator.userId,
      name: creator.email,
      email: NEW_EMAIL,
    });

    expect(await user(creator.userId)).toEqual({
      name: NEW_EMAIL,
      email: NEW_EMAIL,
    });
  });

  it("revokes the user's pending password reset links when the email changes", async () => {
    const creator = await invitedCreator();
    const other = await invitedCreator();
    await requestPasswordReset(creator.email);
    await requestPasswordReset(other.email);
    const now = new Date();
    await prisma.verification.create({
      data: {
        id: new ObjectId().toHexString(),
        identifier: "email-verification:token",
        value: creator.userId,
        expiresAt: new Date(now.getTime() + 60_000),
        createdAt: now,
        updatedAt: now,
      },
    });

    await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(await resetLinks(creator.userId)).toBe(0);
    expect(await resetLinks(other.userId)).toBe(1);
    expect(
      await prisma.verification.count({ where: { value: creator.userId } }),
    ).toBe(1);
  });

  it("sends a new invitation to a user without a password", async () => {
    const creator = await invitedCreator();
    const logged = captureLogs();

    await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(await invitationLinks(NEW_EMAIL)).toBe(1);
    expect(logged()).not.toContain(NEW_EMAIL);
    expect(logged()).not.toContain(creator.email);
  });

  it("sends no invitation to a user with a password", async () => {
    const creator = await invitedCreator({ hasPassword: true });

    await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(await user(creator.userId)).toEqual({
      name: "Renamed User",
      email: NEW_EMAIL,
    });
    expect(await invitationLinks(NEW_EMAIL)).toBe(0);
  });

  it("locks the email once the creator has a payment account", async () => {
    const creator = await invitedCreator();
    await prisma.creator.update({
      where: { id: creator.creatorId },
      data: { stripeAccountId: "acct_seeded" },
    });

    const result = await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(result).toEqual({
      serverError: "Email is locked once a payment account exists",
    });
    expect((await user(creator.userId)).email).toBe(creator.email);
  });

  it("does not lock the email of a brand member", async () => {
    const creator = await invitedCreator();
    const brand = await seedBrand({ stripeCustomerId: "cus_seeded" });
    await prisma.member.create({
      data: {
        organizationId: brand.organizationId,
        userId: creator.userId,
        role: "member",
        createdAt: new Date(),
      },
    });

    const result = await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(result).toEqual({ data: { success: true } });
  });

  it("returns an inline error when the email is taken", async () => {
    const creator = await invitedCreator();
    const other = await invitedCreator();

    const result = await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: other.email,
    });

    expect(result?.validationErrors).toEqual({
      email: { _errors: ["An account with this email already exists."] },
    });
    expect(await user(creator.userId)).toEqual({
      name: creator.email,
      email: creator.email,
    });
    expect(await invitationLinks(other.email)).toBe(0);
  });

  it("rejects a missing user", async () => {
    const result = await adminUpdateUserAction({
      userId: "000000000000000000000000",
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(result).toEqual({ serverError: "User not found" });
  });

  it.each([
    ["an empty name", { name: "", email: NEW_EMAIL }],
    ["an invalid email", { name: "Renamed User", email: "not-an-email" }],
  ])("rejects %s", async (_, input) => {
    const creator = await invitedCreator();

    const result = await adminUpdateUserAction({
      userId: creator.userId,
      ...input,
    });

    expect(result).toHaveProperty("validationErrors");
    expect((await user(creator.userId)).email).toBe(creator.email);
  });

  it("refuses non-admins", async () => {
    const creator = await invitedCreator();
    setActor({ role: "user" });

    const result = await adminUpdateUserAction({
      userId: creator.userId,
      name: "Renamed User",
      email: NEW_EMAIL,
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect((await user(creator.userId)).email).toBe(creator.email);
  });
});
