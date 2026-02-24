import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DataTable } from "@/components/admin/campaigns/data-table";
import { Heading } from "@/components/admin/navigation/heading";
import { Button } from "@/components/ui/button";
import { isAuthenticated } from "@/lib/auth/helpers";
import { db } from "@/lib/prisma";

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const result = await isAuthenticated();

  if (!result?.user) {
    redirect("/login");
  }

  if (result.user.role !== "admin") {
    notFound();
  }

  const { q } = await searchParams;

  // Fetch all campaigns with relations (filtering is done client-side)
  const campaigns = await db.campaign.findMany({
    ...(typeof q === "string" && q.trim()
      ? { where: { name: { contains: q, mode: "insensitive" as const } } }
      : {}),
    include: {
      brand: true,
      creator: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  // Fetch brand and creator organizations for filter dropdowns
  const [brands, creators] = await Promise.all([
    db.organization.findMany({
      where: { type: "brand" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.organization.findMany({
      where: { type: "creator" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Campaigns"
        description="Manage marketing campaigns across organizations."
        action={
          <Button size="lg" asChild>
            <Link href="/admin/campaigns/new">
              <Plus className="mr-2 h-4 w-4" />
              Add Campaign
            </Link>
          </Button>
        }
      />
      <DataTable data={campaigns as any} brands={brands} creators={creators} />
    </div>
  );
}
