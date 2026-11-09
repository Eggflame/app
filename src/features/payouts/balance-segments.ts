import {
  isStripeHeldSettlementCurrency,
  settlementCurrencyFor,
} from "@/features/payouts/settlement-currency";
import { formatCurrency } from "@/lib/format";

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
 * chart stacks per currency: what's promised to creators (`ready`), what's left over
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
    totalCents: availableCents + pendingCents,
    shortfallCents,
  };
}

export type BalanceSegment = {
  amountLabel: string;
  /** Major units of the row's currency, what the chart stacks. */
  amount: number;
};

export type BalanceRow = {
  currency: string;
  ready: BalanceSegment;
  short: BalanceSegment;
  free: BalanceSegment;
  pending: BalanceSegment;
  totalLabel: string;
  shortfallLabel: string | null;
  /** Ready payouts in an unheld currency folded into this row. */
  settlingNotes: string[];
};

type SettlingPayouts = {
  currency: string;
  cents: number;
  estimatedCents: number | null;
};

/**
 * Ready payout totals in currencies the platform balance does not hold, keyed
 * by the held currency Stripe settles them in. Feed each to `convertCents` to
 * get the estimates `buildBalanceRows` expects.
 */
export function unheldReadyTotals(
  readyByCurrency: Record<string, number>,
): { currency: string; cents: number; settlesIn: string }[] {
  return Object.entries(readyByCurrency)
    .filter(
      ([currency, cents]) =>
        cents > 0 && !isStripeHeldSettlementCurrency(currency),
    )
    .map(([currency, cents]) => ({
      currency: currency.toUpperCase(),
      cents,
      settlesIn: settlementCurrencyFor(currency),
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/**
 * One row per held currency with a nonzero segment, sorted by currency code.
 * Feed it the platform balance (available/pending, from one Stripe call), the
 * releasable-payout totals the home queue already computes, and the
 * display-only estimates of unheld ready totals in their settlement currency
 * (null when the FX lookup failed). Unheld payouts fold into the row they
 * settle in; a failed estimate leaves them out of the amounts and only notes them.
 */
export function buildBalanceRows({
  availableByCurrency,
  pendingByCurrency,
  readyByCurrency,
  estimatedReadyCents = {},
}: {
  availableByCurrency: Record<string, number>;
  pendingByCurrency: Record<string, number>;
  readyByCurrency: Record<string, number>;
  estimatedReadyCents?: Record<string, number | null>;
}): BalanceRow[] {
  const heldReadyCents = new Map<string, number>();
  const settlingByCurrency = new Map<string, SettlingPayouts[]>();
  for (const [rawCurrency, cents] of Object.entries(readyByCurrency)) {
    const currency = rawCurrency.toUpperCase();
    if (isStripeHeldSettlementCurrency(currency)) {
      heldReadyCents.set(currency, (heldReadyCents.get(currency) ?? 0) + cents);
    }
  }
  for (const { currency, cents, settlesIn } of unheldReadyTotals(
    readyByCurrency,
  )) {
    const estimatedCents = estimatedReadyCents[currency] ?? null;
    settlingByCurrency.set(settlesIn, [
      ...(settlingByCurrency.get(settlesIn) ?? []),
      { currency, cents, estimatedCents },
    ]);
    if (estimatedCents != null) {
      heldReadyCents.set(
        settlesIn,
        (heldReadyCents.get(settlesIn) ?? 0) + estimatedCents,
      );
    }
  }

  const currencies = new Set(
    [
      ...Object.keys(availableByCurrency),
      ...Object.keys(pendingByCurrency),
      ...heldReadyCents.keys(),
      ...settlingByCurrency.keys(),
    ]
      .map((currency) => currency.toUpperCase())
      .filter(isStripeHeldSettlementCurrency),
  );

  return [...currencies]
    .sort()
    .map((currency) => ({
      segments: computeCurrencySegments({
        currency,
        availableCents: availableByCurrency[currency] ?? 0,
        pendingCents: pendingByCurrency[currency] ?? 0,
        readyCents: heldReadyCents.get(currency) ?? 0,
      }),
      settling: settlingByCurrency.get(currency) ?? [],
    }))
    .filter(
      ({ segments, settling }) =>
        segments.totalCents > 0 ||
        segments.shortfallCents > 0 ||
        settling.length > 0,
    )
    .map(({ segments, settling }) => toBalanceRow(segments, settling));
}

function listAmounts(payouts: SettlingPayouts[]): string {
  const amounts = payouts.map((p) => formatCurrency(p.cents, p.currency));
  return amounts.length > 1
    ? `${amounts.slice(0, -1).join(", ")} and ${amounts.at(-1)}`
    : (amounts[0] ?? "");
}

function settlingNotes(settling: SettlingPayouts[]): string[] {
  const estimated = settling.filter((p) => p.estimatedCents != null);
  const failed = settling.filter((p) => p.estimatedCents == null);
  return [
    ...(estimated.length > 0
      ? [
          `Includes ${listAmounts(estimated)} in payouts, converted at settlement (estimate)`,
        ]
      : []),
    ...(failed.length > 0
      ? [
          `Excludes ${listAmounts(failed)} in payouts, conversion rate unavailable`,
        ]
      : []),
  ];
}

function toBalanceRow(
  segments: CurrencySegments,
  settling: SettlingPayouts[],
): BalanceRow {
  const segment = (cents: number): BalanceSegment => ({
    amountLabel: formatCurrency(cents, segments.currency),
    amount: cents / 100,
  });

  return {
    currency: segments.currency,
    ready: segment(segments.readyCents - segments.shortfallCents),
    short: segment(segments.shortfallCents),
    free: segment(segments.freeCents),
    pending: segment(segments.pendingCents),
    totalLabel: formatCurrency(segments.totalCents, segments.currency),
    shortfallLabel:
      segments.shortfallCents > 0
        ? `${formatCurrency(segments.shortfallCents, segments.currency)} short`
        : null,
    settlingNotes: settlingNotes(settling),
  };
}
