import { format } from "date-fns";
import { DollarSign } from "lucide-react";
import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  AnimatedTabs,
  AnimatedTabsPanel,
  AnimatedTabsPanels,
} from "@/components/ui/animated-tabs";
import { Separator } from "@/components/ui/separator";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CampaignOverview } from "@/features/campaigns/components/admin/campaign-overview";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import { getAllOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const campaign = await getAdminCampaignWithRelations(id);

  if (!campaign) {
    notFound();
  }

  const [brands, creators] = await Promise.all([
    getAllOrganizationsByType("brand"),
    getAllOrganizationsByType("creator"),
  ]);

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={campaign.name} />

      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary">
          <span className="text-xl font-bold">
            {campaign.name.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-3xl font-bold tracking-tight">
              {campaign.name}
            </h1>
            <StatusBadge status={campaign.status} />
          </div>
          <p className="text-muted-foreground text-sm mt-0.5">
            {campaign.brand?.name || "No brand"} ·{" "}
            {format(new Date(campaign.createdAt), "MMM d, yyyy")}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Budget"
          value={
            campaign.budget != null
              ? `€${campaign.budget.toLocaleString()}`
              : "—"
          }
          icon={DollarSign}
          description="Campaign budget"
        />
      </div>

      <Separator />

      <AnimatedTabs defaultValue="overview" className="w-full space-y-4">
        <TabsList className="justify-start" variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="edit">Edit</TabsTrigger>
        </TabsList>

        <AnimatedTabsPanels>
          <AnimatedTabsPanel value="overview">
            <CampaignOverview campaign={campaign} />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="edit">
            <EditCampaignForm
              initialData={campaign}
              brands={brands}
              creators={creators}
            />
          </AnimatedTabsPanel>
        </AnimatedTabsPanels>
      </AnimatedTabs>
    </div>
  );
}
