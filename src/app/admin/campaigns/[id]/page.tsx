import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/admin/navigation/breadcrumb-context";
import { Heading } from "@/components/shared/admin/navigation/heading";
import { EditCampaignForm } from "@/features/campaigns/components/admin/campaigns/edit-campaign-form";
import { getAdminCampaignById } from "@/features/campaigns/db";
import { getAllOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function EditCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  // Fetch campaign to get data and brandId
  const campaign = await getAdminCampaignById(id);

  if (!campaign) {
    notFound();
  }

  // Fetch Brands
  const brands = await getAllOrganizationsByType("brand");

  // Fetch Creators
  const creators = await getAllOrganizationsByType("creator");

  return (
    <div className="container mx-auto space-y-4">
      <BreadcrumbOverride segment={id} label={campaign.name} />
      <Heading title={campaign.name} description={`Campaign details`} />
      <EditCampaignForm
        initialData={campaign}
        brands={brands}
        creators={creators}
      />
    </div>
  );
}
