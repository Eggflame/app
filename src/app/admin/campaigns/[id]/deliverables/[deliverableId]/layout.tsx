import { db } from "@/lib/prisma";
import { requireRecord } from "@/lib/require-record";

export default async function DeliverableLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string; deliverableId: string }>;
}) {
  const { id, deliverableId } = await params;
  await requireRecord([id, deliverableId], () =>
    db.deliverable.findFirst({
      where: { id: deliverableId, lineItem: { campaignId: id } },
      select: { id: true },
    }),
  );
  return children;
}
