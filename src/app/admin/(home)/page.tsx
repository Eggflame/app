// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { ExternalLinkIcon } from "@/components/icons";
import { BalanceSection } from "@/components/shared/admin/dashboard/balance-section";
import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import { OpenCampaignsCard } from "@/components/shared/admin/dashboard/open-campaigns-card";
import {
  buildQueue,
  getGreeting,
} from "@/components/shared/admin/dashboard/queue";
import { QueueList } from "@/components/shared/admin/dashboard/queue-list";
import { Heading } from "@/components/shared/navigation/heading";
import { stripeDashboardUrl } from "@/config/stripe";
import { getRecentCampaigns } from "@/features/campaigns/db";
import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import { summarizeOutstandingInvoices } from "@/features/invoices/outstanding";
import {
  buildBalanceRows,
  unheldReadyTotals,
} from "@/features/payouts/balance-segments";
import { getPendingPayoutsSummary } from "@/features/payouts/db";
import { isStripeHeldSettlementCurrency } from "@/features/payouts/settlement-currency";
import { getStripeBalanceSummary } from "@/features/payouts/stripe";
import { requireAdmin } from "@/lib/auth-helpers";
import { convertBetweenCurrencies } from "@/lib/fx";
import { getLocale, getTimeZone } from "@/lib/locale";
import { sumCents } from "@/lib/money";

export const metadata: Metadata = { title: "Home" };

export default async function AdminPage() {
  const [auth, locale, timeZone] = await Promise.all([
    requireAdmin(),
    getLocale(),
    getTimeZone(),
  ]);

  const [invoices, pendingSummary, recentCampaigns, balanceSummary] =
    await Promise.all([
      getAllInvoices().then(toEnrichedInvoices),
      getPendingPayoutsSummary(),
      getRecentCampaigns(5, ["draft", "active"]),
      getStripeBalanceSummary(),
    ]);

  const payoutAvailableBalanceCents =
    pendingSummary.count > 0 &&
    isStripeHeldSettlementCurrency(pendingSummary.currency)
      ? balanceSummary === null
        ? null
        : (balanceSummary.available[pendingSummary.currency.toUpperCase()] ??
          sumCents())
      : null;

  const outstanding = summarizeOutstandingInvoices(invoices);

  const queue = buildQueue({
    unpaidCount: outstanding.count,
    unpaidTotal: outstanding.total,
    invoiceCurrency: outstanding.currency,
    invoiceOtherCurrencies: outstanding.otherCurrencies,
    pendingPayoutCount: pendingSummary.count,
    pendingPayoutTotal: pendingSummary.total,
    payoutCurrency: pendingSummary.currency,
    payoutOtherCurrencies: pendingSummary.otherCurrencies,
    payoutAvailableBalanceCents,
  });

  const estimatedReadyCents = Object.fromEntries(
    await Promise.all(
      unheldReadyTotals(pendingSummary.totalsByCurrency).map(
        async ({ currency, cents, settlesIn }) =>
          [
            currency,
            await convertBetweenCurrencies(cents, currency, settlesIn),
          ] as const,
      ),
    ),
  );

  const balanceRows = buildBalanceRows({
    availableByCurrency: balanceSummary?.available ?? {},
    pendingByCurrency: balanceSummary?.pending ?? {},
    readyByCurrency: pendingSummary.totalsByCurrency,
    estimatedReadyCents,
  });

  const showBalance = balanceSummary === null || balanceRows.length > 0;

  const firstName = auth.user.name?.split(" ")[0] || "there";
  const now = new Date();
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone,
  }).format(now);

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title={`${getGreeting(now, timeZone)}, ${firstName}`}
        description={dateLabel}
        action={
          <a
            href={stripeDashboardUrl("")}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-small text-muted-foreground transition-colors hover:text-foreground"
          >
            Open Stripe dashboard
            <ExternalLinkIcon className="size-3.5" />
          </a>
        }
      />

      <DashboardSection title="Your queue">
        <QueueList rows={queue} />
      </DashboardSection>

      <div className="grid gap-6 lg:grid-cols-2">
        <BalanceSection
          rows={balanceRows}
          unavailable={balanceSummary === null}
        />
        <OpenCampaignsCard
          campaigns={recentCampaigns}
          className={showBalance ? undefined : "lg:col-span-2"}
        />
      </div>
    </div>
  );
}
