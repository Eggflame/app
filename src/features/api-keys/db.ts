import { db } from "@/lib/prisma";

export const getOrganizationApiKeys = async (organizationId: string) => {
  // biome-ignore lint/plugin/no-unbounded-find-many: API keys of one organization
  return await db.apiKey.findMany({
    where: { referenceId: organizationId },
    select: {
      id: true,
      name: true,
      start: true,
      createdAt: true,
      lastRequest: true,
    },
    orderBy: { createdAt: "desc" },
  });
};

export type ApiKeyRow = Awaited<
  ReturnType<typeof getOrganizationApiKeys>
>[number];

export const deleteOrganizationApiKey = async (
  organizationId: string,
  keyId: string,
) => {
  const { count } = await db.apiKey.deleteMany({
    where: { id: keyId, referenceId: organizationId },
  });
  return count > 0;
};
