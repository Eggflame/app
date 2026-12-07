import { db } from "@/lib/prisma";
import { requireRecord } from "@/lib/require-record";

export default async function CampaignLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireRecord([id], () =>
    db.campaign.findUnique({ where: { id }, select: { id: true } }),
  );
  return children;
}
