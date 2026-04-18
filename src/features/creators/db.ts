import { db } from "@/lib/prisma";

export async function getCreatorByStripeAccountId(stripeAccountId: string) {
  return await db.creator.findFirst({
    where: { stripeAccountId },
    include: { organization: true },
  });
}

export async function updateCreatorStripeVerified(
  id: string,
  stripeVerified: boolean,
) {
  return await db.creator.update({
    where: { id },
    data: { stripeVerified },
  });
}
