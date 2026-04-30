import { CampaignCreatePage } from "@/features/campaigns/components/admin/campaign-create-page";
import { getBrandsForCampaignCreate } from "@/features/brands/db";
import { getVerifiedCreatorsForCampaignCreate } from "@/features/creators/db";
import { requireAdmin } from "@/lib/auth-helpers";

export default async function NewCampaignPage() {
  await requireAdmin();
  const [brands, creators] = await Promise.all([
    getBrandsForCampaignCreate(),
    getVerifiedCreatorsForCampaignCreate(),
  ]);
  return <CampaignCreatePage brands={brands} creators={creators} />;
}
