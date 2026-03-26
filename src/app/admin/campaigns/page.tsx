import { Heading } from "@/components/shared/navigation/heading";
import { CampaignsDataTable as DataTable } from "@/features/campaigns/components/admin/campaigns/data-table";
import { getAllCampaignsWithRelations } from "@/features/campaigns/db";
import { getAllOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireAdmin();

  const { q } = await searchParams;

  const [campaigns, brands, creators] = await Promise.all([
    getAllCampaignsWithRelations(typeof q === "string" ? q : undefined),
    getAllOrganizationsByType("brand"),
    getAllOrganizationsByType("creator"),
  ]);

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Campaigns"
        description="Manage marketing campaigns across creators and brands."
      />
      <DataTable data={campaigns} brands={brands} creators={creators} />
    </div>
  );
}
