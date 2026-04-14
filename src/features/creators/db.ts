import { db } from "@/lib/prisma";

export async function getCreatorByStripeAccountId(stripeAccountId: string) {
  return await db.organization.findFirst({
    where: { stripeAccountId },
  });
}

export async function updateCreatorStripeVerified(
  id: string,
  stripeVerified: boolean,
) {
  return await db.organization.update({
    where: { id },
    data: { stripeVerified },
  });
}
