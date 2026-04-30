import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export const getCreatorInvoiceByPayoutId = async (payoutId: string) => {
  return db.creatorInvoice.findUnique({ where: { payoutId } });
};

export const createCreatorInvoice = async (
  data: Prisma.CreatorInvoiceUncheckedCreateInput,
) => {
  return db.creatorInvoice.create({ data });
};
