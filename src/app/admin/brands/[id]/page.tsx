import { DollarSign, Mail, Plus, Users, Workflow } from "lucide-react";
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
import { Separator } from "@/components/ui/separator";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddCampaignDialog } from "@/features/campaigns/components/admin/add-campaign-dialog";
import { CampaignsTable } from "@/features/campaigns/components/admin/campaigns-table";
import { DeleteOrganizationCard } from "@/features/organizations/components/admin/delete-organization-card";
import { EditOrganizationForm } from "@/features/organizations/components/admin/edit-organization-form";
import { InvitationsTable } from "@/features/organizations/components/admin/invitations-table";
import { InviteMemberDialog } from "@/features/organizations/components/admin/invite-member-dialog";
import { MembersTable } from "@/features/organizations/components/admin/members-table";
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

  const totalBudget = brand.campaigns.reduce(
    (sum, c) => sum + (c.budget ?? 0),
    0,
  );

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={brand.name} />
      <EntityHeader
        id={id}
        name={brand.name}
        slug={brand.slug}
        type={brand.type}
        createdAt={brand.createdAt}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          title="Total Budget"
          value={`€${totalBudget.toLocaleString()}`}
          icon={DollarSign}
          description="Across all campaigns"
        />
        <StatCard
          title="Pending Invitations"
          value={pendingInvitations}
          icon={Mail}
          description="Awaiting response"
        />
      </div>

      <Separator />

      <AnimatedTabs defaultValue="overview" className="w-full space-y-4">
        <TabsList className="justify-start" variant="line">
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

        <AnimatedTabsPanels>
          <AnimatedTabsPanel value="overview">
            <div>
              <EditOrganizationForm
                initialData={{
                  id: brand.id,
                  name: brand.name,
                  slug: brand.slug,
                  type: brand.type,
                }}
              />
            </div>
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="members">
            <Card>
              <CardHeader>
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  {brand.members.length}{" "}
                  {brand.members.length === 1 ? "member" : "members"}
                </CardDescription>
                <CardAction>
                  <InviteMemberDialog organizationId={brand.id}>
                    <Button variant="outline" size="sm">
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Invite Member
                    </Button>
                  </InviteMemberDialog>
                </CardAction>
              </CardHeader>
              <CardContent>
                <MembersTable
                  members={brand.members}
                  organizationId={brand.id}
                />
              </CardContent>
            </Card>
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="invitations">
            <Card>
              <CardHeader>
                <CardTitle>Invitations</CardTitle>
                <CardDescription>
                  {brand.invitations.length}{" "}
                  {brand.invitations.length === 1
                    ? "invitation"
                    : "invitations"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <InvitationsTable invitations={brand.invitations} />
              </CardContent>
            </Card>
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
