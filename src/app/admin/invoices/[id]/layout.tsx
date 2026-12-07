import { db } from "@/lib/prisma";
import { requireRecord } from "@/lib/require-record";

export default async function InvoiceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireRecord([id], () =>
    db.invoice.findUnique({ where: { id }, select: { id: true } }),
  );
  return children;
}
