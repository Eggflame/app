import { formatDistanceToNowStrict } from "date-fns";
import {
  ArrowRight,
  Banknote,
  FileText,
  type LucideIcon,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Heading } from "@/components/shared/navigation/heading";
import { StatusBadge } from "@/components/shared/status-badge";
import { getRecentCampaigns } from "@/features/campaigns/db";
import { getAllInvoices, toEnrichedInvoices } from "@/features/invoices/db";
import { NotificationsList } from "@/features/notifications/components/notifications-list";
import { getAdminNotificationsForUser } from "@/features/notifications/db";
import { getPendingPayoutsSummary } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency } from "@/lib/format";
import { convertCents } from "@/lib/fx";
import { getLocale } from "@/lib/locale";
import { logger } from "@/lib/logger";
import { stripeDashboardUrl } from "@/config/stripe";
import { stripe } from "@/lib/stripe";
import { cn } from "@/lib/utils";

type QueueRow = {
  key: string;
  title: string;
  meta: string;
  href: string | null;
  icon: LucideIcon;
  tone: "warning" | "info" | "muted";
};

async function AdminPage() {
  const [auth, locale] = await Promise.all([requireAdmin(), getLocale()]);

  const [invoices, pendingSummary, recentCampaigns, notifications, usdBalance] =
    await Promise.all([
      getAllInvoices().then(toEnrichedInvoices),
      getPendingPayoutsSummary(),
      getRecentCampaigns(5, ["draft", "active"]),
      getAdminNotificationsForUser(auth.user.id),
      getUsdResidualCents(),
    ]);
  const usdInEurCents =
    usdBalance > 0 ? await convertCents(usdBalance, "USD", "EUR") : 0;
  const recentNotifications = notifications.items.slice(0, 5);

  const unpaidInvoices = invoices.filter(
    (inv) => inv.status !== "paid" && inv.status !== "void",
  );
  const unpaidTotal = unpaidInvoices.reduce(
    (sum, inv) => sum + inv.amountDue,
    0,
  );
  const invoiceCurrency = invoices[0]?.currency ?? "eur";

  const queue = buildQueue({
    unpaidCount: unpaidInvoices.length,
    unpaidTotal,
    invoiceCurrency,
    pendingPayoutCount: pendingSummary.count,
    pendingPayoutTotal: pendingSummary.total,
    payoutCurrency: pendingSummary.currency,
    payoutOtherCurrencies: pendingSummary.otherCurrencies,
    usdResidualCents: usdBalance,
    usdResidualEurCents: usdInEurCents,
  });

  const firstName = auth.user.name?.split(" ")[0] || "there";
  const now = new Date();
  const greeting = getGreeting(now);
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(now);

  return (
    <div className="container mx-auto space-y-6">
      <Heading title={`${greeting}, ${firstName}`} description={dateLabel} />

      <Section title="Your queue">
        <ul className="divide-y rounded-lg border">
          {queue.map((row) => {
            const isInteractive = row.href !== null;
            const inner = (
              <div
                className={cn(
                  "flex items-center gap-4 px-4 py-3 transition-colors",
                  isInteractive && "group hover:bg-muted/40",
                )}
              >
                <ToneIcon icon={row.icon} tone={row.tone} />
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "text-sm font-medium leading-tight",
                      row.tone === "muted" && "text-muted-foreground",
                    )}
                  >
                    {row.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {row.meta}
                  </p>
                </div>
                {isInteractive ? (
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground/60 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-foreground" />
                ) : null}
              </div>
            );
            const isExternal = row.href?.startsWith("http") ?? false;
            return (
              <li key={row.key}>
                {isInteractive && row.href ? (
                  isExternal ? (
                    <a
                      href={row.href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {inner}
                    </a>
                  ) : (
                    <Link href={row.href}>{inner}</Link>
                  )
                ) : (
                  inner
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <div className="flex flex-col gap-6 md:flex-row md:items-stretch">
        <Section
          className="flex flex-1 flex-col"
          title="Active campaigns"
          action={
            <Link
              href="/admin/campaigns"
              className="inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
            >
              View all
              <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          {recentCampaigns.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border py-8 text-center text-sm text-muted-foreground">
              No active campaigns.
            </div>
          ) : (
            <ul className="divide-y rounded-lg border">
              {recentCampaigns.map((campaign) => (
                <li key={campaign.id}>
                  <Link
                    href={`/admin/campaigns/${campaign.id}`}
                    className="group flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium leading-tight">
                        {campaign.name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {campaign.brand.organization.name}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <StatusBadge status={campaign.status} />
                      <span className="hidden whitespace-nowrap text-right text-xs text-muted-foreground tabular-nums sm:block">
                        {formatDistanceToNowStrict(campaign.createdAt, {
                          addSuffix: true,
                        })}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          className="flex flex-1 flex-col"
          title="Notifications"
          action={
            <Link
              href="/admin/notifications"
              className="inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
            >
              View all
              <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          {recentNotifications.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border py-8 text-center text-sm text-muted-foreground">
              No notifications yet.
            </div>
          ) : (
            <NotificationsList items={recentNotifications} />
          )}
        </Section>
      </div>
    </div>
  );
}

function Section({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function ToneIcon({
  icon: Icon,
  tone,
}: {
  icon: LucideIcon;
  tone: "warning" | "info" | "muted";
}) {
  const styles =
    tone === "warning"
      ? "bg-warning/10 text-warning"
      : tone === "info"
        ? "bg-info/10 text-info"
        : "bg-muted text-muted-foreground";
  return (
    <div
      className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${styles}`}
    >
      <Icon className="size-4" />
    </div>
  );
}

function getGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const USD_CONVERT_THRESHOLD_EUR_CENTS = 200_000;
const STRIPE_BALANCE_DASHBOARD_URL = stripeDashboardUrl(
  "/balance/overview?currency=usd&action=currency-conversion",
);

async function getUsdResidualCents(): Promise<number> {
  try {
    const balance = await stripe.balance.retrieve();
    const usd = balance.available.find((b) => b.currency === "usd");
    return usd?.amount ?? 0;
  } catch (error) {
    logger.warn({ error }, "Failed to read Stripe balance for USD residual");
    return 0;
  }
}

function buildQueue({
  unpaidCount,
  unpaidTotal,
  invoiceCurrency,
  pendingPayoutCount,
  pendingPayoutTotal,
  payoutCurrency,
  payoutOtherCurrencies,
  usdResidualCents,
  usdResidualEurCents,
}: {
  unpaidCount: number;
  unpaidTotal: number;
  invoiceCurrency: string;
  pendingPayoutCount: number;
  pendingPayoutTotal: number;
  payoutCurrency: string;
  payoutOtherCurrencies: number;
  usdResidualCents: number;
  usdResidualEurCents: number | null;
}): QueueRow[] {
  return [
    unpaidCount === 0
      ? {
          key: "invoices",
          title: "No unpaid invoices",
          meta: "All invoices are settled.",
          href: null,
          icon: FileText,
          tone: "muted" as const,
        }
      : {
          key: "invoices",
          title: `${formatCurrency(unpaidTotal, invoiceCurrency)} outstanding`,
          meta: `Across ${unpaidCount} unpaid invoice${unpaidCount === 1 ? "" : "s"}`,
          href: "/admin/invoices?status=draft,open",
          icon: FileText,
          tone: "warning" as const,
        },
    pendingPayoutCount === 0
      ? {
          key: "payouts",
          title: "No payouts pending release",
          meta: "Creators are up to date.",
          href: null,
          icon: Banknote,
          tone: "muted" as const,
        }
      : {
          key: "payouts",
          title: `${formatCurrency(pendingPayoutTotal, payoutCurrency)} ready to release`,
          meta:
            payoutOtherCurrencies > 0
              ? `Across ${pendingPayoutCount} pending payout${pendingPayoutCount === 1 ? "" : "s"} (+${payoutOtherCurrencies} other currenc${payoutOtherCurrencies === 1 ? "y" : "ies"})`
              : `Across ${pendingPayoutCount} pending payout${pendingPayoutCount === 1 ? "" : "s"}`,
          href: "/admin/payouts?payoutStatus=pending",
          icon: Banknote,
          tone: "info" as const,
        },
    buildUsdResidualRow(usdResidualCents, usdResidualEurCents),
  ];
}

function buildUsdResidualRow(
  usdCents: number,
  eurEquivalentCents: number | null,
): QueueRow {
  if (usdCents === 0) {
    return {
      key: "usd-residual",
      title: "USD balance is empty",
      meta: "No residual to convert.",
      href: null,
      icon: Wallet,
      tone: "muted",
    };
  }
  const amountLabel = formatCurrency(usdCents, "USD");
  const aboveThreshold =
    eurEquivalentCents !== null &&
    eurEquivalentCents >= USD_CONVERT_THRESHOLD_EUR_CENTS;
  return {
    key: "usd-residual",
    title: `USD balance: ${amountLabel}`,
    meta: aboveThreshold
      ? "Above the convert threshold."
      : "Below the convert threshold.",
    href: STRIPE_BALANCE_DASHBOARD_URL,
    icon: Wallet,
    tone: aboveThreshold ? "info" : "muted",
  };
}

export default AdminPage;
