import { Plus } from "lucide-react";
import Link from "next/link";
import { Heading } from "@/components/admin/navigation/heading";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/features/campaigns/components/admin/campaigns/data-table";
import { getAllCampaignsWithRelations } from "@/features/campaigns/db";
import { getAllOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth/helpers";

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireAdmin();

  const { q } = await searchParams;

  // Fetch all campaigns with relations (filtering is done client-side)
  const campaigns = await getAllCampaignsWithRelations(
    typeof q === "string" ? q : undefined,
  );

  // Fetch brand and creator organizations for filter dropdowns
  const [brands, creators] = await Promise.all([
    getAllOrganizationsByType("brand"),
    getAllOrganizationsByType("creator"),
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
