import { Mail, Plus, Users, Workflow } from "lucide-react";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatCard } from "@/components/shared/stat-card";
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
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddCampaignDialog } from "@/features/campaigns/components/admin/add-campaign-dialog";
import { CampaignsTable } from "@/features/campaigns/components/admin/campaigns-table";
import { DeleteOrganizationCard } from "@/features/organizations/components/admin/delete-organization-card";
import { EditOrganizationForm } from "@/features/organizations/components/admin/edit-organization-form";
import { InvitationsDataTable } from "@/features/organizations/components/admin/invitations-data-table";
import { MembersDataTable } from "@/features/organizations/components/admin/members-data-table";
import { StripeBillingCard } from "@/features/organizations/components/admin/stripe-billing-card";
import { getOrganizationWithRelationsForBrand } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function BrandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const brand = await getOrganizationWithRelationsForBrand(id);

  if (!brand) {
    notFound();
  }

  const pendingInvitations = brand.invitations.filter(
    (i) => i.status === "pending",
  ).length;

  return (
    <div className="container mx-auto space-y-8">
      <BreadcrumbOverride segment={id} label={brand.name} />

      <div className="space-y-5">
        <EntityHeader
          id={id}
          name={brand.name}
          slug={brand.slug}
          type={brand.type}
          createdAt={brand.createdAt}
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            title="Members"
            value={brand.members.length}
            icon={Users}
            description="Team members"
          />
          <StatCard
            title="Campaigns"
            value={brand.campaigns.length}
            icon={Workflow}
            description="Total campaigns"
          />
          <StatCard
            title="Pending Invitations"
            value={pendingInvitations}
            icon={Mail}
            description="Awaiting response"
          />
        </div>
      </div>

      <AnimatedTabs defaultValue="overview" className="w-full space-y-6">
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Profile</TabsTrigger>
            <TabsTrigger value="members">
              Members ({brand.members.length})
            </TabsTrigger>
            <TabsTrigger value="invitations">
              Invitations ({brand.invitations.length})
            </TabsTrigger>
            <TabsTrigger value="campaigns">
              Campaigns ({brand.campaigns.length})
            </TabsTrigger>
            <TabsTrigger value="billing">Billing</TabsTrigger>
            <TabsTrigger value="danger">Danger Zone</TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsPanels>
          <AnimatedTabsPanel value="overview">
            <EditOrganizationForm
              initialData={{
                id: brand.id,
                name: brand.name,
                slug: brand.slug,
                type: brand.type,
              }}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="members">
            <MembersDataTable
              members={brand.members}
              organizationId={brand.id}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="invitations">
            <InvitationsDataTable invitations={brand.invitations} />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="campaigns">
            <Card>
              <CardHeader>
                <CardTitle>Campaigns</CardTitle>
                <CardDescription>
                  {brand.campaigns.length}{" "}
                  {brand.campaigns.length === 1 ? "campaign" : "campaigns"}
                </CardDescription>
                <CardAction>
                  <AddCampaignDialog brandId={brand.id}>
                    <Button variant="outline" size="sm">
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      New Campaign
                    </Button>
                  </AddCampaignDialog>
                </CardAction>
              </CardHeader>
              <CardContent>
                <CampaignsTable
                  campaigns={brand.campaigns}
                  relatedLabel="Creator"
                />
              </CardContent>
            </Card>
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="billing">
            <StripeBillingCard
              organizationId={brand.id}
              stripeCustomerId={brand.stripeCustomerId}
              billingAddress={brand.billingAddress}
              taxId={brand.taxId}
              paymentTerms={brand.paymentTerms}
              autoFinalizeInvoices={brand.autoFinalizeInvoices}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="danger">
            <DeleteOrganizationCard
              organizationId={brand.id}
              organizationName={brand.name}
              type={brand.type}
            />
          </AnimatedTabsPanel>
        </AnimatedTabsPanels>
      </AnimatedTabs>
    </div>
  );
}
