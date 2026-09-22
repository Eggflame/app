import { db } from "@/lib/prisma";

export const getCreatorForMember = async (
  userId: string,
  activeOrganizationId: string | null | undefined,
) => {
  return await db.creator.findFirst({
    where: {
      organization: { members: { some: { userId } } },
      ...(activeOrganizationId ? { organizationId: activeOrganizationId } : {}),
    },
    include: { organization: true },
  });
};
