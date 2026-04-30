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
