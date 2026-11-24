import { CampaignsTable } from "@/features/brand-app/campaign/components/campaigns-table";
import { getBrandCampaigns } from "@/features/brand-app/campaign/db";
import { buildBrandCampaignListRows } from "@/features/brand-app/campaign/view-model";
import { BrandPageTitle } from "@/features/brand-app/components/brand-headings";
import { requireBrand } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function BrandCampaignsPage() {
  const { brand } = await requireBrand();
  const [campaigns, locale] = await Promise.all([
    getBrandCampaigns(brand.organizationId),
    getLocale(),
  ]);
  const rows = buildBrandCampaignListRows(campaigns);

  return (
    <div className="flex flex-col gap-6">
      <BrandPageTitle>Campaigns</BrandPageTitle>
      <CampaignsTable rows={rows} locale={locale} />
    </div>
  );
}
