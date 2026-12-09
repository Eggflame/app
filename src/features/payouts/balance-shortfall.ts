import { formatCurrency, formatDate } from "@/lib/format";
import { type Cents, subtractCents } from "@/lib/money";

/**
 * A payout is releasable as soon as its deliverable is approved and its
 * invoice is paid, even if the platform balance can't yet cover the transfer.
 * This describes that gap so the UI can show a heads-up instead of blocking
 * the release button.
 */
export type BalanceShortfall = {
  availableCents: Cents;
  shortfallCents: Cents;
  currency: string;
};

export function computeBalanceShortfall({
  availableCents,
  neededCents,
  currency,
}: {
  availableCents: Cents;
  neededCents: Cents;
  currency: string;
}): BalanceShortfall | null {
  if (neededCents <= 0 || availableCents >= neededCents) return null;
  return {
    availableCents,
    shortfallCents: subtractCents(neededCents, availableCents),
    currency,
  };
}

/**
 * Splits the shortfall message into a linkable "Top up in Stripe" middle
 * section so callers with rich text (a link to the Stripe balance page) and
 * callers with plain text (the home queue row) can share the same wording.
 */
export function balanceShortfallParts(
  shortfall: BalanceShortfall,
  fundsAvailableAt: Date | null,
): { prefix: string; linkLabel: string; suffix: string } {
  const available = formatCurrency(
    shortfall.availableCents,
    shortfall.currency,
  );
  const short = formatCurrency(shortfall.shortfallCents, shortfall.currency);
  return {
    prefix: `Stripe balance is ${available}, ${short} short. `,
    linkLabel: "Top up in Stripe",
    suffix: fundsAvailableAt
      ? `, or wait for this invoice's funds on ${formatDate(fundsAvailableAt)}.`
      : ".",
  };
}

export function balanceShortfallText(
  shortfall: BalanceShortfall,
  fundsAvailableAt: Date | null,
): string {
  const { prefix, linkLabel, suffix } = balanceShortfallParts(
    shortfall,
    fundsAvailableAt,
  );
  return `${prefix}${linkLabel}${suffix}`;
}
