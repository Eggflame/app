import { stripeDashboardUrl } from "@/config/stripe";
import { formatCurrency } from "@/lib/format";

const USD_CONVERT_URL = stripeDashboardUrl(
  "/balance/overview?currency=usd&action=currency-conversion",
);

export type CurrencySegments = {
  currency: string;
  availableCents: number;
  readyCents: number;
  freeCents: number;
  pendingCents: number;
  totalCents: number;
  shortfallCents: number;
};

/**
 * Splits one currency's Stripe balance into the three amounts the home page
 * bar draws to scale: what's promised to creators (`ready`), what's left over
 * (`free`) and what Stripe hasn't settled yet (`pending`). `ready` can exceed
 * `available` since a payout is releasable before the platform balance can
 * cover it (see releasablePayoutGate); `free` floors at zero and the gap
 * becomes `shortfallCents` instead of going negative.
 */
export function computeCurrencySegments({
  currency,
  availableCents,
  pendingCents,
  readyCents,
}: {
  currency: string;
  availableCents: number;
  pendingCents: number;
  readyCents: number;
}): CurrencySegments {
  const freeCents = Math.max(availableCents - readyCents, 0);
  const shortfallCents = Math.max(readyCents - availableCents, 0);
  return {
    currency,
    availableCents,
    readyCents,
    freeCents,
    pendingCents,
    totalCents: readyCents + freeCents + pendingCents,
    shortfallCents,
  };
}

export type BalanceSegment = {
  amountCents: number;
  amountLabel: string;
};

export type BalanceRow = {
  currency: string;
  ready: BalanceSegment;
  free: BalanceSegment;
  pending: BalanceSegment;
  shortfallLabel: string | null;
  convertHref: string | null;
};

/**
 * One row per currency with a nonzero segment, sorted by currency code. Feed
 * it the platform balance (available/pending, from one Stripe call) and the
 * releasable-payout totals the home queue already computes.
 */
export function buildBalanceRows({
  availableByCurrency,
  pendingByCurrency,
  readyByCurrency,
}: {
  availableByCurrency: Record<string, number>;
  pendingByCurrency: Record<string, number>;
  readyByCurrency: Record<string, number>;
}): BalanceRow[] {
  const currencies = new Set(
    [
      ...Object.keys(availableByCurrency),
      ...Object.keys(pendingByCurrency),
      ...Object.keys(readyByCurrency),
    ].map((currency) => currency.toUpperCase()),
  );

  return [...currencies]
    .sort()
    .map((currency) =>
      computeCurrencySegments({
        currency,
        availableCents: availableByCurrency[currency] ?? 0,
        pendingCents: pendingByCurrency[currency] ?? 0,
        readyCents: readyByCurrency[currency] ?? 0,
      }),
    )
    .filter((segments) => segments.totalCents > 0)
    .map(toBalanceRow);
}

function toBalanceRow(segments: CurrencySegments): BalanceRow {
  return {
    currency: segments.currency,
    ready: {
      amountCents: segments.readyCents,
      amountLabel: formatCurrency(segments.readyCents, segments.currency),
    },
    free: {
      amountCents: segments.freeCents,
      amountLabel: formatCurrency(segments.freeCents, segments.currency),
    },
    pending: {
      amountCents: segments.pendingCents,
      amountLabel: formatCurrency(segments.pendingCents, segments.currency),
    },
    shortfallLabel:
      segments.shortfallCents > 0
        ? `${formatCurrency(segments.shortfallCents, segments.currency)} short`
        : null,
    convertHref:
      segments.currency === "USD" && segments.availableCents > 0
        ? USD_CONVERT_URL
        : null,
  };
}
