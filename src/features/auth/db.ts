import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export const updateUser = async (id: string, data: Prisma.UserUpdateInput) => {
  return await db.user.update({
    where: { id },
    data,
  });
};

export const updateUserEmailAndRevokePasswordResets = async (
  id: string,
  data: Prisma.UserUpdateInput,
) => {
  await db.$transaction([
    db.user.update({ where: { id }, data }),
    db.verification.deleteMany({
      where: { value: id, identifier: { startsWith: "reset-password:" } },
    }),
  ]);
};

export const getUserById = async (id: string) => {
  return await db.user.findUnique({ where: { id } });
};

export const belongsToOrganizationWithPaymentAccount = async (
  userId: string,
) => {
  const member = await db.member.findFirst({
    where: {
      userId,
      organization: { creator: { stripeAccountId: { not: null } } },
    },
    select: { id: true },
  });
  return !!member;
};

export const getUserByEmail = async (email: string) => {
  return await db.user.findUnique({ where: { email } });
};

export const getLatestInvitationSentAt = async (email: string) => {
  const verification = await db.verification.findFirst({
    where: { value: { contains: `"email":${JSON.stringify(email)}` } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return verification?.createdAt ?? null;
};

export const getOrganizationKindForUser = async (
  userId: string,
  activeOrganizationId?: string | null,
): Promise<"brand" | "creator" | null> => {
  const member = await db.member.findFirst({
    where: {
      userId,
      ...(activeOrganizationId ? { organizationId: activeOrganizationId } : {}),
    },
    select: {
      organization: {
        select: {
          brand: { select: { id: true } },
          creator: { select: { id: true } },
        },
      },
    },
  });
  if (member?.organization.brand) return "brand";
  if (member?.organization.creator) return "creator";
  return null;
};
