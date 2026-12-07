import type { Metadata } from "next";
import { getBrandsForCampaignCreate } from "@/features/brands/db";
import { CampaignCreatePage } from "@/features/campaigns/components/admin/campaign-create-page";
import {
  getCreatorsForCampaignCreate,
  verifiedCreatorsOnly,
} from "@/features/creators/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { getLocale, getTimeZone } from "@/lib/locale";

export const metadata: Metadata = { title: "New campaign" };

export default async function NewCampaignPage() {
  await requireAdmin();
  const [brands, creators, locale, timeZone] = await Promise.all([
    getBrandsForCampaignCreate(),
    getCreatorsForCampaignCreate(),
    getLocale(),
    getTimeZone(),
  ]);
  return (
    <CampaignCreatePage
      brands={brands}
      creators={verifiedCreatorsOnly(creators)}
      locale={locale}
      timeZone={timeZone}
    />
  );
}
