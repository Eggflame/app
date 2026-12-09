import { cookies } from "next/headers";
import { TIMEZONE_COOKIE_NAME } from "@/config/app";
import { campaignChartPeriod } from "@/features/brand-app/campaign-period";
import { BrandHomeView } from "@/features/brand-app/components/brand-home-view";
import {
  getBrandActiveCampaignsForHome,
  getBrandDailyClicksForLinks,
  getBrandLatestPosts,
  getBrandUnpaidInvoices,
} from "@/features/brand-app/db";
import {
  brandGreetingFor,
  homeSummaryLine,
  toHomeCampaignRows,
  toLatestPostRows,
} from "@/features/brand-app/home";
import { toBrandInvoiceRows } from "@/features/brand-app/invoices";
import { requireBrand } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";
import { asCents } from "@/lib/money";

export default async function BrandHomePage() {
  const { user, brand } = await requireBrand();
  const [unpaidSources, activeSources, latestPostSources, locale, cookieStore] =
    await Promise.all([
      getBrandUnpaidInvoices(brand.organizationId),
      getBrandActiveCampaignsForHome(brand.organizationId),
      getBrandLatestPosts(brand.organizationId, 5),
      getLocale(),
      cookies(),
    ]);

  const now = new Date();
  const timeZone = cookieStore.get(TIMEZONE_COOKIE_NAME)?.value;

  const linkIds: string[] = [];
  let minStart: Date | null = null;
  let maxEnd: Date | null = null;
  for (const campaign of activeSources) {
    const period = campaignChartPeriod(
      {
        status: "active",
        activatedAt: campaign.activatedAt,
        deadlines: campaign.lineItems.map((item) => item.deliverable?.deadline),
      },
      now,
    );
    if (!period) continue;
    if (!minStart || period.start < minStart) {
      minStart = period.start;
    }
    if (!maxEnd || period.end > maxEnd) {
      maxEnd = period.end;
    }
    for (const item of campaign.lineItems) {
      if (item.deliverable?.trackedLink) {
        linkIds.push(item.deliverable.trackedLink.id);
      }
    }
  }

  const dailyRows =
    minStart && maxEnd && linkIds.length > 0
      ? await getBrandDailyClicksForLinks(
          brand.organizationId,
          linkIds,
          minStart,
          maxEnd < now ? maxEnd : now,
        )
      : [];

  const unpaidInvoices = toBrandInvoiceRows(
    unpaidSources.map((source) => ({
      ...source,
      stripeInvoiceAmountDue: asCents(source.stripeInvoiceAmountDue),
    })),
    now,
  );
  const activeCampaigns = toHomeCampaignRows(activeSources, dailyRows, now);
  const latestPosts = toLatestPostRows(latestPostSources);

  return (
    <BrandHomeView
      greeting={brandGreetingFor(user.name, now, timeZone)}
      summaryLine={homeSummaryLine(
        activeCampaigns.length,
        unpaidInvoices.length,
      )}
      unpaidInvoices={unpaidInvoices}
      activeCampaigns={activeCampaigns}
      latestPosts={latestPosts}
      locale={locale}
    />
  );
}
