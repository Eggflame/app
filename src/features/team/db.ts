import { db } from "@/lib/prisma";

export const getOrganizationTeamMembers = async (organizationId: string) => {
  // biome-ignore lint/plugin/no-unbounded-find-many: members of one organization
  return await db.member.findMany({
    where: { organizationId },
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
};

export const getOrganizationMember = async (memberId: string) => {
  return await db.member.findUnique({
    where: { id: memberId },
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
};

export const deleteTeamMemberAndUser = async (
  userId: string,
  email?: string,
) => {
  await db.$transaction([
    ...(email
      ? [
          db.verification.deleteMany({
            where: {
              identifier: { startsWith: "magic-link:" },
              value: { contains: `"email":${JSON.stringify(email)}` },
            },
          }),
        ]
      : []),
    db.session.deleteMany({ where: { userId } }),
    db.account.deleteMany({ where: { userId } }),
    db.member.deleteMany({ where: { userId } }),
    db.user.delete({ where: { id: userId } }),
  ]);
};
