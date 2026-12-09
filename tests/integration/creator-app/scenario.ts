import { prisma } from "../../helpers/db";
import { type SeedCreatorOptions, seedCreator } from "../../helpers/seed";
import { ADMIN_EMAIL } from "../../setup/sandbox";
import { signInAsMember } from "../members";

/** Seeds a creator and signs in a member of its organization as the actor. */
export async function signedInCreator(options: SeedCreatorOptions = {}) {
  const creator = await seedCreator(options);
  const member = await signInAsMember(creator.organizationId);
  return { ...creator, member };
}

export async function creatorRow(creatorId: string) {
  return await prisma.creator.findUniqueOrThrow({ where: { id: creatorId } });
}

export async function organizationName(organizationId: string) {
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
  });
  return organization.name;
}

export async function channelsOf(creatorId: string) {
  return await prisma.channel.findMany({
    where: { creatorId },
    select: {
      id: true,
      platform: true,
      handle: true,
      url: true,
      followerCount: true,
    },
    orderBy: { createdAt: "asc" },
  });
}

/** Makes the seeded admin an owner of the organization, so only the role check keeps them out of creator actions. */
export async function adminJoins(organizationId: string) {
  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: ADMIN_EMAIL },
  });
  await prisma.member.create({
    data: {
      organizationId,
      userId: admin.id,
      role: "owner",
      createdAt: new Date(),
    },
  });
}
