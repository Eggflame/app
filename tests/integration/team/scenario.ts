import { prisma } from "../../helpers/db";

/** Counts the unused magic links Better Auth stored for the email. */
export async function invitationLinks(email: string): Promise<number> {
  return await prisma.verification.count({
    where: {
      identifier: { startsWith: "magic-link:" },
      value: { contains: `"email":${JSON.stringify(email)}` },
    },
  });
}
