import { db } from "@/lib/prisma";
import { requireRecord } from "@/lib/require-record";

export default async function BrandLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireRecord([id], () =>
    db.brand.findUnique({
      where: { organizationId: id },
      select: { id: true },
    }),
  );
  return children;
}
