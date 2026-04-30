import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { Separator } from "@/components/ui/separator";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeleteOrganizationSection } from "@/features/admins/components/delete-organization-section";
import { EditOrganizationForm } from "@/features/admins/components/edit-organization-form";
import { PeopleDataTable } from "@/features/admins/components/people-data-table";
import { getAllBrands } from "@/features/brands/db";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { CreatorSettingsSection } from "@/features/creators/components/admin/creator-settings-section";
import { PayoutsSection } from "@/features/creators/components/admin/payouts-section";
import { getCreatorDetail } from "@/features/creators/db";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CreatorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const org = await getCreatorDetail(id);

  if (!org?.creator) {
    notFound();
  }

  const creator = org.creator;
  const brands = await getAllBrands();

  let stripeStatus = null;
  if (creator.stripeAccountId) {
    try {
      stripeStatus = await getStripeAccountStatus(creator.stripeAccountId);
    } catch {
      // stripeStatus remains null; section will show degraded state
    }
  }

  const pendingInvitations = org.invitations.filter(
    (i) => i.status === "pending",
  ).length;
  const peopleCount = org.members.length + pendingInvitations;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={org.name} />

      <EntityHeader
        id={id}
        name={org.name}
        slug={org.slug}
        createdAt={org.createdAt}
      />

      <AnimatedTabs defaultValue="overview" className="w-full space-y-6">
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="people">
              People
              <TabCount>{peopleCount}</TabCount>
            </TabsTrigger>
            <TabsTrigger value="campaigns">
              Campaigns
              <TabCount>{org.campaigns.length}</TabCount>
            </TabsTrigger>
            <TabsTrigger value="payouts">Payouts</TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">
          <div className="space-y-8">
            <EditOrganizationForm
              initialData={{
                id: org.id,
                name: org.name,
                slug: org.slug,
                type: "creator",
              }}
            />
            <Separator />
            <CreatorSettingsSection
              organizationId={org.id}
              platformMetadata={
                creator.platformMetadata as Array<{
                  platform: string;
                  followerCount: number;
                }> | null
              }
              payoutMode={creator.payoutMode}
            />
            <Separator />
            <DeleteOrganizationSection
              organizationId={org.id}
              organizationName={org.name}
              type="creator"
            />
          </div>
        </AnimatedTabsContent>

        <AnimatedTabsContent value="people">
          <PeopleDataTable
            members={org.members}
            invitations={org.invitations}
            organizationId={org.id}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="campaigns">
          <CampaignsSubDataTable
            campaigns={org.campaigns.map((c) => ({
              ...c,
              brand: { name: c.brand.organization.name },
            }))}
            relatedLabel="Brand"
            brandId={brands[0]?.id || ""}
            brands={brands}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="payouts">
          <PayoutsSection
            organizationId={org.id}
            creatorId={creator.id}
            payoutMode={creator.payoutMode}
            platformMetadata={
              creator.platformMetadata as React.ComponentProps<
                typeof PayoutsSection
              >["platformMetadata"]
            }
            stripeAccountId={creator.stripeAccountId}
            stripeStatus={stripeStatus}
          />
        </AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}
