import { format } from "date-fns";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  Plus,
} from "lucide-react";
import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  AnimatedTabs,
  AnimatedTabsPanel,
  AnimatedTabsPanels,
} from "@/components/ui/animated-tabs";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddDeliverableDialog } from "@/features/campaigns/components/admin/add-deliverable-dialog";
import { CampaignOverview } from "@/features/campaigns/components/admin/campaign-overview";
import { DeliverablesTable } from "@/features/campaigns/components/admin/deliverables-table";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import { getAdminCampaignWithDeliverables } from "@/features/campaigns/db";
import { getAllOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const campaign = await getAdminCampaignWithDeliverables(id);

  if (!campaign) {
    notFound();
  }

  const [brands, creators] = await Promise.all([
    getAllOrganizationsByType("brand"),
    getAllOrganizationsByType("creator"),
  ]);

  const inProgressCount = campaign.deliverables.filter(
    (d) =>
      d.status === "pending" ||
      d.status === "draft" ||
      d.status === "submitted" ||
      d.status === "revision",
  ).length;

  const completedCount = campaign.deliverables.filter(
    (d) => d.status === "approved" || d.status === "published",
  ).length;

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
          title="Deliverables"
          value={campaign.deliverables.length}
          icon={ClipboardList}
          description="Total deliverables"
        />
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
        <StatCard
          title="In Progress"
          value={inProgressCount}
          icon={Clock}
          description="Pending or in review"
        />
        <StatCard
          title="Completed"
          value={completedCount}
          icon={CheckCircle2}
          description="Approved or published"
        />
      </div>

      <Separator />

      <AnimatedTabs defaultValue="overview" className="w-full space-y-4">
        <TabsList className="justify-start" variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="deliverables">
            Deliverables ({campaign.deliverables.length})
          </TabsTrigger>
          <TabsTrigger value="edit">Edit</TabsTrigger>
        </TabsList>

        <AnimatedTabsPanels>
          <AnimatedTabsPanel value="overview">
            <CampaignOverview campaign={campaign} />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="deliverables">
            <Card>
              <CardHeader>
                <CardTitle>Deliverables</CardTitle>
                <CardDescription>
                  {campaign.deliverables.length}{" "}
                  {campaign.deliverables.length === 1
                    ? "deliverable"
                    : "deliverables"}
                </CardDescription>
                <CardAction>
                  <AddDeliverableDialog
                    campaignId={campaign.id}
                    creators={creators}
                  >
                    <Button variant="outline" size="sm">
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Add Deliverable
                    </Button>
                  </AddDeliverableDialog>
                </CardAction>
              </CardHeader>
              <CardContent>
                <DeliverablesTable deliverables={campaign.deliverables} />
              </CardContent>
            </Card>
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
