import { Mail, Users, Workflow } from "lucide-react";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatCard } from "@/components/shared/stat-card";
import {
  AnimatedTabs,
  AnimatedTabsPanel,
  AnimatedTabsPanels,
} from "@/components/ui/animated-tabs";
import { Separator } from "@/components/ui/separator";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { CreatorSettingsCard } from "@/features/organizations/components/admin/creator-settings-card";
import { DeleteOrganizationCard } from "@/features/organizations/components/admin/delete-organization-card";
import { EditOrganizationForm } from "@/features/organizations/components/admin/edit-organization-form";
import { InvitationsDataTable } from "@/features/organizations/components/admin/invitations-data-table";
import { MembersDataTable } from "@/features/organizations/components/admin/members-data-table";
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
          value={creator.campaigns.length}
          icon={Workflow}
          description="Assigned campaigns"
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
            Campaigns ({creator.campaigns.length})
          </TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="stripe">Stripe</TabsTrigger>
          <TabsTrigger value="danger">Danger Zone</TabsTrigger>
        </TabsList>

        <AnimatedTabsPanels>
          <AnimatedTabsPanel value="overview">
            <EditOrganizationForm
              initialData={{
                id: creator.id,
                name: creator.name,
                slug: creator.slug,
                type: creator.type,
              }}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="members">
            <MembersDataTable
              members={creator.members}
              organizationId={creator.id}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="invitations">
            <InvitationsDataTable invitations={creator.invitations} />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="campaigns">
            <CampaignsSubDataTable
              campaigns={creator.campaigns}
              relatedLabel="Brand"
              brandId={brands[0]?.id || ""}
              brands={brands}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="settings">
            <CreatorSettingsCard
              organizationId={creator.id}
              platformMetadata={
                creator.platformMetadata as Array<{
                  platform: string;
                  followerCount: number;
                }> | null
              }
              payoutMode={creator.payoutMode}
            />
          </AnimatedTabsPanel>

          <AnimatedTabsPanel value="stripe">
            <StripeAccountCard
              stripeAccountId={creator.stripeAccountId}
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
