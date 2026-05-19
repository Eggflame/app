import { db } from "@/lib/prisma";

/**
 * Returns the single Platform row, if any. Production has exactly one
 * Platform — the admin organisation's subtype row.
 */
export const getPlatform = async () => {
  return db.platform.findFirst();
};

export const getPlatformByOrganizationId = async (organizationId: string) => {
  return db.platform.findUnique({ where: { organizationId } });
};

export type PlatformMember = {
  id: string;
  userId: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
};

/**
 * Returns Members of the Platform organisation. Resolves the Platform's
 * `organizationId` inline so the caller can run this in parallel with
 * `getPlatform()` instead of awaiting it first.
 */
export const getPlatformMembers = async (): Promise<PlatformMember[]> => {
  const platform = await db.platform.findFirst({
    select: { organizationId: true },
  });
  if (!platform) return [];
  const rows = await db.member.findMany({
    where: { organizationId: platform.organizationId },
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: { id: true, name: true, email: true, emailVerified: true },
      },
    },
  });
  return rows.map((m) => ({
    id: m.id,
    userId: m.user.id,
    name: m.user.name,
    email: m.user.email,
    emailVerified: m.user.emailVerified,
    createdAt: m.createdAt,
  }));
};
