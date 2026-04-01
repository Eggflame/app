import { Heading } from "@/components/shared/navigation/heading";
import { CampaignsDataTable as DataTable } from "@/features/campaigns/components/admin/campaigns/data-table";
import { getAllCampaignsWithRelations } from "@/features/campaigns/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CampaignsPage() {
  await requireAdmin();

  const campaigns = await getAllCampaignsWithRelations();

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Campaigns"
        description="Manage marketing campaigns across creators and brands."
      />
      <DataTable data={campaigns} />
    </div>
  );
}
