import { Mail, MonitorPlay, Plus, Users, Workflow } from "lucide-react";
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
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { ChannelsCard } from "@/features/organizations/components/admin/channels-card";
import { DeleteOrganizationCard } from "@/features/organizations/components/admin/delete-organization-card";
import { EditOrganizationForm } from "@/features/organizations/components/admin/edit-organization-form";
import { InvitationsTable } from "@/features/organizations/components/admin/invitations-table";
import { InviteMemberDialog } from "@/features/organizations/components/admin/invite-member-dialog";
import { MembersTable } from "@/features/organizations/components/admin/members-table";
import { StripeAccountCard } from "@/features/organizations/components/admin/stripe-account-card";
import {
  getAllOrganizationsByType,
  getOrganizationWithRelationsForCreator,
} from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CreatorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const creator = await getOrganizationWithRelationsForCreator(id);

  if (!creator) {
    notFound();
  }

  // Fetch available brands for the campaign dialog
  const brands = await getAllOrganizationsByType("brand");

  let stripeStatus = null;
  if (creator.stripeAccountId) {
    try {
      stripeStatus = await getStripeAccountStatus(creator.stripeAccountId);
    } catch {
      // stripeStatus remains null; card will show degraded state
    }
  }

  const pendingInvitations = creator.invitations.filter(
    (i) => i.status === "pending",
  ).length;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={creator.name} />
      <EntityHeader
        id={id}
        name={creator.name}
        slug={creator.slug}
        type={creator.type}
        createdAt={creator.createdAt}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Members"
          value={creator.members.length}
          icon={Users}
          description="Team members"
        />
        <StatCard
          title="Campaigns"
          value={creator.assignedCampaigns.length}
          icon={Workflow}
          description="Assigned campaigns"
        />
        <StatCard
          title="Channels"
          value={creator.channels.length}
          icon={MonitorPlay}
          description="Connected platforms"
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
            Members ({creator.members.length})
          </TabsTrigger>
          <TabsTrigger value="invitations">
            Invitations ({creator.invitations.length})
          </TabsTrigger>
          <TabsTrigger value="campaigns">
            Campaigns ({creator.assignedCampaigns.length})
          </TabsTrigger>
          <TabsTrigger value="stripe">Stripe</TabsTrigger>
          <TabsTrigger value="danger">Danger Zone</TabsTrigger>
        </TabsList>

        <AnimatedTabsPanels>
          <AnimatedTabsPanel value="overview">
            <div className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-6">
              <EditOrganizationForm
                initialData={{
                  id: creator.id,
                  name: creator.name,
                  slug: creator.slug,
                  type: creator.type,
                }}
              />
              <ChannelsCard
                organizationId={creator.id}
                channels={creator.channels}
              />
            </div>
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="members">
            <Card>
              <CardHeader>
                <CardTitle>Members</CardTitle>
                <CardDescription>
                  {creator.members.length}{" "}
                  {creator.members.length === 1 ? "member" : "members"}
                </CardDescription>
                <CardAction>
                  <InviteMemberDialog organizationId={creator.id}>
                    <Button variant="outline" size="sm">
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Invite Member
                    </Button>
                  </InviteMemberDialog>
                </CardAction>
              </CardHeader>
              <CardContent>
                <MembersTable
                  members={creator.members}
                  organizationId={creator.id}
                />
              </CardContent>
            </Card>
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="invitations">
            <Card>
              <CardHeader>
                <CardTitle>Invitations</CardTitle>
                <CardDescription>
                  {creator.invitations.length}{" "}
                  {creator.invitations.length === 1
                    ? "invitation"
                    : "invitations"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <InvitationsTable invitations={creator.invitations} />
              </CardContent>
            </Card>
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="campaigns">
            <Card>
              <CardHeader>
                <CardTitle>Campaigns</CardTitle>
                <CardDescription>
                  {creator.assignedCampaigns.length}{" "}
                  {creator.assignedCampaigns.length === 1
                    ? "campaign"
                    : "campaigns"}
                </CardDescription>
                <CardAction>
                  <AddCampaignDialog
                    brandId={brands[0]?.id || ""}
                    creatorId={creator.id}
                    brands={brands}
                  >
                    <Button variant="outline" size="sm">
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      New Campaign
                    </Button>
                  </AddCampaignDialog>
                </CardAction>
              </CardHeader>
              <CardContent>
                <CampaignsTable
                  campaigns={creator.assignedCampaigns}
                  relatedLabel="Brand"
                />
              </CardContent>
            </Card>
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="stripe">
            <StripeAccountCard
              stripeAccountId={creator.stripeAccountId}
              onboardingComplete={creator.onboardingComplete}
              stripeStatus={stripeStatus}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="danger">
            <div className="max-w-2xl">
              <DeleteOrganizationCard
                organizationId={creator.id}
                organizationName={creator.name}
                type={creator.type}
              />
            </div>
          </AnimatedTabsPanel>
        </AnimatedTabsPanels>
      </AnimatedTabs>
    </div>
  );
}
