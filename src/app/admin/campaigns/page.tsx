import { CheckCircle2, FileEdit, Megaphone } from "lucide-react";
import { Heading } from "@/components/shared/navigation/heading";
import { StatCard } from "@/components/shared/stat-card";
import { CampaignsDataTable as DataTable } from "@/features/campaigns/components/admin/data-table";
import { ExportCampaignsCsvButton } from "@/features/campaigns/components/admin/export-campaigns-csv-button";
import { getAllCampaignsWithRelations } from "@/features/campaigns/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CampaignsPage() {
  await requireAdmin();

  const campaigns = await getAllCampaignsWithRelations();

  const draft = campaigns.filter((c) => c.status === "draft").length;
  const active = campaigns.filter((c) => c.status === "active").length;
  const completed = campaigns.filter((c) => c.status === "completed").length;

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Campaigns"
        description="Manage marketing campaigns across creators and brands."
        action={<ExportCampaignsCsvButton />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Draft" value={draft} icon={FileEdit} />
        <StatCard title="Active" value={active} icon={Megaphone} />
        <StatCard title="Completed" value={completed} icon={CheckCircle2} />
      </div>

      <DataTable data={campaigns} />
    </div>
  );
}
