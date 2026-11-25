import { Banknote, FileText, type LucideIcon } from "lucide-react";
import { computeBalanceShortfall } from "@/features/payouts/balance-shortfall";
import { formatCurrency } from "@/lib/format";

export type QueueRow = {
  key: string;
  title: string;
  meta: string;
  href: string | null;
  icon: LucideIcon;
  tone: "warning" | "neutral" | "muted";
};

export function getGreeting(date: Date, timeZone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone,
    }).format(date),
  );
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function buildQueue({
  unpaidCount,
  unpaidTotal,
  invoiceCurrency,
  pendingPayoutCount,
  pendingPayoutTotal,
  payoutCurrency,
  payoutOtherCurrencies,
  payoutAvailableBalanceCents,
}: {
  unpaidCount: number;
  unpaidTotal: number;
  invoiceCurrency: string;
  pendingPayoutCount: number;
  pendingPayoutTotal: number;
  payoutCurrency: string;
  payoutOtherCurrencies: number;
  /** Platform available balance in `payoutCurrency`, or null when not read. */
  payoutAvailableBalanceCents: number | null;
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
    buildPayoutsRow({
      pendingPayoutCount,
      pendingPayoutTotal,
      payoutCurrency,
      payoutOtherCurrencies,
      payoutAvailableBalanceCents,
    }),
  ];
}

function buildPayoutsRow({
  pendingPayoutCount,
  pendingPayoutTotal,
  payoutCurrency,
  payoutOtherCurrencies,
  payoutAvailableBalanceCents,
}: {
  pendingPayoutCount: number;
  pendingPayoutTotal: number;
  payoutCurrency: string;
  payoutOtherCurrencies: number;
  payoutAvailableBalanceCents: number | null;
}): QueueRow {
  if (pendingPayoutCount === 0) {
    return {
      key: "payouts",
      title: "No payouts pending release",
      meta: "Creators are up to date.",
      href: null,
      icon: Banknote,
      tone: "muted",
    };
  }
  const countMeta =
    payoutOtherCurrencies > 0
      ? `Across ${pendingPayoutCount} pending payout${pendingPayoutCount === 1 ? "" : "s"} (+${payoutOtherCurrencies} other currenc${payoutOtherCurrencies === 1 ? "y" : "ies"})`
      : `Across ${pendingPayoutCount} pending payout${pendingPayoutCount === 1 ? "" : "s"}`;
  const shortfall =
    payoutAvailableBalanceCents != null
      ? computeBalanceShortfall({
          availableCents: payoutAvailableBalanceCents,
          neededCents: pendingPayoutTotal,
          currency: payoutCurrency,
        })
      : null;
  const available = shortfall
    ? formatCurrency(shortfall.availableCents, shortfall.currency)
    : null;
  const short = shortfall
    ? formatCurrency(shortfall.shortfallCents, shortfall.currency)
    : null;
  return {
    key: "payouts",
    title: `${formatCurrency(pendingPayoutTotal, payoutCurrency)} ready to release`,
    meta: shortfall
      ? `${countMeta}. Stripe balance is ${available}, ${short} short.`
      : countMeta,
    href: "/admin/payouts?payoutStatus=pending",
    icon: Banknote,
    tone: shortfall ? "warning" : "neutral",
  };
}
