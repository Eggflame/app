import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

/** Returns the single Platform row (the admin organisation subtype). */
export const getPlatform = async () => {
  return db.platform.findFirst();
};

export const updatePlatform = async (
  id: string,
  data: Prisma.PlatformUpdateInput,
) => {
  return db.platform.update({ where: { id }, data });
};

export type PlatformMember = {
  id: string;
  userId: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: string | null;
  createdAt: Date;
};

/**
 * Returns Members of the Platform organisation. Resolves organizationId
 * inline so callers can run this in parallel with `getPlatform()`.
 */
export const getPlatformMembers = async (): Promise<PlatformMember[]> => {
  const platform = await db.platform.findFirst({
    select: { organizationId: true },
  });
  if (!platform) return [];
  // biome-ignore lint/plugin/no-unbounded-find-many: members of the platform organization
  const rows = await db.member.findMany({
    where: { organizationId: platform.organizationId },
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          emailVerified: true,
          role: true,
        },
      },
    },
  });
  return rows.map((m) => ({
    id: m.id,
    userId: m.user.id,
    name: m.user.name,
    email: m.user.email,
    emailVerified: m.user.emailVerified,
    role: m.user.role,
    createdAt: m.createdAt,
  }));
};
