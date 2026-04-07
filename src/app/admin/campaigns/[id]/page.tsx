import { format } from "date-fns";
import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

  return (
    <div className="container mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
          <span className="text-sm font-semibold text-primary">
            {campaign.name.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">
              {campaign.name}
            </h1>
            <Badge
              variant={
                campaign.status === "active"
                  ? "success"
                  : campaign.status === "completed"
                    ? "secondary"
                    : "outline"
              }
              className="capitalize"
            >
              {campaign.status}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm mt-0.5">
            {campaign.brand?.name || "No brand"} ·{" "}
            {format(new Date(campaign.createdAt), "MMM d, yyyy")}
          </p>
        </div>
      </div>

      <Tabs defaultValue="overview" className="w-full space-y-6">
        <TabsList className="justify-start" variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="deliverables">
            Deliverables ({campaign.deliverables.length})
          </TabsTrigger>
          <TabsTrigger value="edit">Edit</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <CampaignOverview campaign={campaign} />
        </TabsContent>

        <TabsContent value="deliverables">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>Deliverables</CardTitle>
                <CardDescription>
                  {campaign.deliverables.length}{" "}
                  {campaign.deliverables.length === 1
                    ? "deliverable"
                    : "deliverables"}
                </CardDescription>
              </div>
              <AddDeliverableDialog
                campaignId={campaign.id}
                creators={creators}
              >
                <Button variant="outline" size="sm">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add Deliverable
                </Button>
              </AddDeliverableDialog>
            </CardHeader>
            <CardContent>
              <DeliverablesTable deliverables={campaign.deliverables} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="edit">
          <EditCampaignForm
            initialData={campaign}
            brands={brands}
            creators={creators}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
