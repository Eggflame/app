import { db } from "@/lib/prisma";
import { requireRecord } from "@/lib/require-record";

export default async function CreatorLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireRecord([id], () =>
    db.organization.findFirst({
      where: { id, creator: { isNot: null } },
      select: { id: true },
    }),
  );
  return children;
}
