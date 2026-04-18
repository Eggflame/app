import { Mail, Users, Workflow } from "lucide-react";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatCard } from "@/components/shared/stat-card";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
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

  const org = await getOrganizationWithRelationsForBrand(id);

  if (!org || !org.brand) {
    notFound();
  }

  const brand = org.brand;
  const pendingInvitations = org.invitations.filter(
    (i) => i.status === "pending",
  ).length;

  return (
    <div className="container mx-auto space-y-8">
      <BreadcrumbOverride segment={id} label={org.name} />

      <div className="space-y-5">
        <EntityHeader
          id={id}
          name={org.name}
          slug={org.slug}
          type="brand"
          createdAt={org.createdAt}
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            title="Members"
            value={org.members.length}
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
              Members ({org.members.length})
            </TabsTrigger>
            <TabsTrigger value="invitations">
              Invitations ({org.invitations.length})
            </TabsTrigger>
            <TabsTrigger value="campaigns">
              Campaigns ({brand.campaigns.length})
            </TabsTrigger>
            <TabsTrigger value="billing">Billing</TabsTrigger>
            <TabsTrigger value="danger">Danger Zone</TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">
          <EditOrganizationForm
            initialData={{
              id: org.id,
              name: org.name,
              slug: org.slug,
              type: "brand",
            }}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="members">
          <MembersDataTable members={org.members} organizationId={org.id} />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="invitations">
          <InvitationsDataTable invitations={org.invitations} />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="campaigns">
          <CampaignsSubDataTable
            campaigns={brand.campaigns.map((c) => ({
              ...c,
              lineItems: c.lineItems.map((li) => ({
                creator: li.creator
                  ? { name: li.creator.organization.name }
                  : null,
              })),
            }))}
            relatedLabel="Creator"
            brandId={brand.id}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="billing">
          <StripeBillingCard
            organizationId={org.id}
            stripeCustomerId={brand.stripeCustomerId}
            billingAddress={brand.billingAddress}
            taxId={brand.taxId}
            paymentTerms={brand.paymentTerms}
            autoFinalizeInvoices={brand.autoFinalizeInvoices}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="danger">
          <DeleteOrganizationCard
            organizationId={org.id}
            organizationName={org.name}
            type="brand"
          />
        </AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}
