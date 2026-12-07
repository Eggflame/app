import { db } from "@/lib/prisma";
import { requireRecord } from "@/lib/require-record";

export default async function PayoutLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireRecord([id], () =>
    db.payout.findUnique({ where: { id }, select: { id: true } }),
  );
  return children;
}
