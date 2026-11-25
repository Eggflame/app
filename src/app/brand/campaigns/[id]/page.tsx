import { notFound } from "next/navigation";
import { CampaignDetail } from "@/features/brand-app/campaign/components/campaign-detail";
import { getBrandCampaignDetail } from "@/features/brand-app/campaign/db";
import { buildBrandCampaignViewModel } from "@/features/brand-app/campaign/view-model";
import { requireBrand } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function BrandCampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { brand } = await requireBrand();
  const { id } = await params;

  const now = new Date();
  const [detail, locale] = await Promise.all([
    getBrandCampaignDetail({
      organizationId: brand.organizationId,
      campaignId: id,
      today: now,
    }),
    getLocale(),
  ]);

  if (!detail) {
    notFound();
  }

  const viewModel = buildBrandCampaignViewModel(detail, now);

  return <CampaignDetail campaign={viewModel} locale={locale} />;
}
