import { Heading } from "@/components/shared/admin/navigation/heading";
import { CreateCampaignForm } from "@/features/campaigns/components/admin/campaigns/create-campaign-form";
import { getAllOrganizationsByType } from "@/features/organizations/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function CreateCampaignPage() {
  await requireAdmin();

  // Fetch Brands
  const brands = await getAllOrganizationsByType("brand");

  // Fetch Creators
  const creators = await getAllOrganizationsByType("creator");

  return (
    <div className="container mx-auto space-y-4">
      <Heading
        title="Create Campaign"
        description="Launch a new campaign for a brand."
      />
      <CreateCampaignForm brands={brands} creators={creators} />
    </div>
  );
}
