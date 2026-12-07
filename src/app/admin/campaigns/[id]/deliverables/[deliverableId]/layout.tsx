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
  await requireRecord([id, deliverableId], async () => {
    const deliverable = await db.deliverable.findUnique({
      where: { id: deliverableId },
      select: { lineItem: { select: { campaignId: true } } },
    });
    return deliverable?.lineItem.campaignId === id;
  });
  return children;
}
