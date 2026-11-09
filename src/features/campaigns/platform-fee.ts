import { lineItemsSubtotalCents } from "@/features/campaigns/invoice-totals";
import { toCents, toMajor } from "@/lib/money";

export const DEFAULT_PLATFORM_FEE_PERCENT = 25;

const PERCENT_TEXT = /^\d{0,3}(\.\d{0,2})?$/;

export function percentFromText(text: string): number | null {
  if (!PERCENT_TEXT.test(text)) return null;
  const percent = text === "" || text === "." ? 0 : Number(text);
  return percent > 100 ? null : percent;
}

export function platformFeeFromPercent(
  subtotalCents: number,
  percent: number,
): number {
  return Math.round((subtotalCents * percent) / 100);
}

export function percentFromPlatformFee(
  subtotalCents: number,
  feeCents: number,
): number {
  if (subtotalCents <= 0) return DEFAULT_PLATFORM_FEE_PERCENT;
  const percent = Math.round((feeCents / subtotalCents) * 10_000) / 100;
  return Math.min(100, Math.max(0, percent));
}

export function platformFeeCents({
  subtotalCents,
  platformFeePercent,
  platformFeeAmount,
}: {
  subtotalCents: number;
  platformFeePercent: number | null | undefined;
  platformFeeAmount: number;
}): number {
  return typeof platformFeePercent === "number"
    ? platformFeeFromPercent(subtotalCents, platformFeePercent)
    : platformFeeAmount;
}

/**
 * Recomputes the fee amount (major units) from the percentage and the line
 * items, so a saved amount cannot drift from percentage mode. Falls back to
 * the given subtotal when the input carries no line items.
 */
export function withPlatformFeeFromPercent<
  T extends {
    platformFeePercent?: number | null;
    platformFeeAmount?: number;
    lineItems?: { amount: number }[];
  },
>(data: T, fallbackSubtotalCents = 0): T {
  if (typeof data.platformFeePercent !== "number") return data;
  const subtotalCents = data.lineItems
    ? lineItemsSubtotalCents(
        data.lineItems.map((item) => ({ amountCents: toCents(item.amount) })),
      )
    : fallbackSubtotalCents;
  return {
    ...data,
    platformFeeAmount: toMajor(
      platformFeeFromPercent(subtotalCents, data.platformFeePercent),
    ),
  };
}
