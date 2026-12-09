// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { PageTitle } from "@/components/shared/page-title";
import { CampaignsTable } from "@/features/brand-app/campaign/components/campaigns-table";
import { getBrandCampaigns } from "@/features/brand-app/campaign/db";
import { buildBrandCampaignListRows } from "@/features/brand-app/campaign/view-model";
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
      <PageTitle>Campaigns</PageTitle>
      <CampaignsTable rows={rows} locale={locale} />
    </div>
  );
}
