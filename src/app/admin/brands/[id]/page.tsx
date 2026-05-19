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
import { StripeBillingCard } from "@/features/brands/components/admin/stripe-billing-card";
import { getBrandDetail, isBrandCurrencyLocked } from "@/features/brands/db";
import { CampaignsSubDataTable } from "@/features/campaigns/components/admin/campaigns-sub-data-table";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function BrandDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const org = await getBrandDetail(id);

  if (!org?.brand) {
    notFound();
  }

  const brand = org.brand;
  const currencyLocked = await isBrandCurrencyLocked(brand.id);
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

      <AnimatedTabs
        defaultValue="overview"
        urlParam="tab"
        tabs={["overview", "people", "campaigns", "billing"]}
        className="w-full space-y-6"
      >
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="people">
              People
              <TabCount>{peopleCount}</TabCount>
            </TabsTrigger>
            <TabsTrigger value="campaigns">
              Campaigns
              <TabCount>{brand.campaigns.length}</TabCount>
            </TabsTrigger>
            <TabsTrigger value="billing">Billing</TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">
          <div className="space-y-8">
            <EditOrganizationForm
              initialData={{
                id: org.id,
                name: org.name,
                slug: org.slug,
                type: "brand",
              }}
            />
            <Separator />
            <DeleteOrganizationSection
              organizationId={org.id}
              organizationName={org.name}
              type="brand"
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
            campaigns={brand.campaigns.map((c) => ({
              ...c,
              lineItems: c.lineItems.map((li) => ({
                creator: li.creator
                  ? { name: li.creator.organization.name }
                  : null,
              })),
            }))}
            relatedLabel="Creator"
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="billing">
          <StripeBillingCard
            organizationId={org.id}
            stripeCustomerId={brand.stripeCustomerId}
            billingEmail={brand.billingEmail}
            billingAddress={brand.billingAddress}
            taxId={brand.taxId}
            currency={brand.currency}
            currencyLocked={currencyLocked}
            paymentTerms={brand.paymentTerms}
            autoFinalizeInvoices={brand.autoFinalizeInvoices}
          />
        </AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}
