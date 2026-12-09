import {
  isStripeHeldSettlementCurrency,
  settlementCurrencyFor,
} from "@/features/payouts/settlement-currency";
import { formatCurrency } from "@/lib/format";
import {
  type Cents,
  type Major,
  subtractCents,
  sumCents,
  toMajor,
} from "@/lib/money";

export type CurrencySegments = {
  currency: string;
  availableCents: Cents;
  readyCents: Cents;
  freeCents: Cents;
  pendingCents: Cents;
  totalCents: Cents;
  shortfallCents: Cents;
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
  availableCents: Cents;
  pendingCents: Cents;
  readyCents: Cents;
}): CurrencySegments {
  const freeCents =
    availableCents > readyCents
      ? subtractCents(availableCents, readyCents)
      : sumCents();
  const shortfallCents =
    readyCents > availableCents
      ? subtractCents(readyCents, availableCents)
      : sumCents();
  return {
    currency,
    availableCents,
    readyCents,
    freeCents,
    pendingCents,
    totalCents: sumCents(availableCents, pendingCents),
    shortfallCents,
  };
}

export type BalanceSegment = {
  amountLabel: string;
  /** Major units of the row's currency, what the chart stacks. */
  amount: Major;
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
  cents: Cents;
  settlesIn: string;
  estimatedCents: Cents | null;
};

/**
 * Ready payout totals in currencies the platform balance does not hold, keyed
 * by the held currency Stripe settles them in. Feed each to `convertBetweenCurrencies` to
 * get the estimates `buildBalanceRows` expects.
 */
export function unheldReadyTotals(
  readyByCurrency: Record<string, Cents>,
): { currency: string; cents: Cents; settlesIn: string }[] {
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
  availableByCurrency: Record<string, Cents>;
  pendingByCurrency: Record<string, Cents>;
  readyByCurrency: Record<string, Cents>;
  estimatedReadyCents?: Record<string, Cents | null>;
}): BalanceRow[] {
  const heldReadyCents = new Map<string, Cents>();
  const settling: SettlingPayouts[] = unheldReadyTotals(readyByCurrency).map(
    (total) => ({
      ...total,
      estimatedCents: estimatedReadyCents[total.currency] ?? null,
    }),
  );
  for (const [rawCurrency, cents] of Object.entries(readyByCurrency)) {
    const currency = rawCurrency.toUpperCase();
    if (isStripeHeldSettlementCurrency(currency)) {
      heldReadyCents.set(
        currency,
        sumCents(heldReadyCents.get(currency) ?? sumCents(), cents),
      );
    }
  }
  for (const { settlesIn, estimatedCents } of settling) {
    if (estimatedCents != null) {
      heldReadyCents.set(
        settlesIn,
        sumCents(heldReadyCents.get(settlesIn) ?? sumCents(), estimatedCents),
      );
    }
  }

  const currencies = new Set(
    [
      ...Object.keys(availableByCurrency),
      ...Object.keys(pendingByCurrency),
      ...heldReadyCents.keys(),
      ...settling.map((payouts) => payouts.settlesIn),
    ]
      .map((currency) => currency.toUpperCase())
      .filter(isStripeHeldSettlementCurrency),
  );

  return [...currencies]
    .sort()
    .map((currency) => ({
      segments: computeCurrencySegments({
        currency,
        availableCents: availableByCurrency[currency] ?? sumCents(),
        pendingCents: pendingByCurrency[currency] ?? sumCents(),
        readyCents: heldReadyCents.get(currency) ?? sumCents(),
      }),
      folded: settling.filter((payouts) => payouts.settlesIn === currency),
    }))
    .filter(
      ({ segments, folded }) =>
        segments.totalCents > 0 ||
        segments.shortfallCents > 0 ||
        folded.length > 0,
    )
    .map(({ segments, folded }) => toBalanceRow(segments, folded));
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
  const segment = (cents: Cents): BalanceSegment => ({
    amountLabel: formatCurrency(cents, segments.currency),
    amount: toMajor(cents),
  });

  return {
    currency: segments.currency,
    ready: segment(subtractCents(segments.readyCents, segments.shortfallCents)),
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
