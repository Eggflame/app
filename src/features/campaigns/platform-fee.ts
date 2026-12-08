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
  // biome-ignore lint/plugin: percent to basis points, not a unit conversion
  return Math.round((subtotalCents * Math.round(percent * 100)) / 10_000);
}

export function platformFeeFieldsDisabled({
  percent,
  amountCents,
}: {
  percent: number | null;
  amountCents: number;
}): { percent: boolean; amount: boolean } {
  return {
    percent: percent === null && amountCents > 0,
    amount: percent !== null,
  };
}

export function platformFeeAmountAfterPercentChange(
  percent: number | null,
  amountCents: number,
): number {
  return percent === null ? 0 : amountCents;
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
 * items, so a saved amount cannot drift from percentage mode. A request that
 * leaves out the percentage or the line items falls back to the stored ones.
 */
export function withPlatformFeeFromPercent<
  T extends {
    platformFeePercent?: number | null;
    platformFeeAmount?: number;
    lineItems?: { amount: number }[];
  },
>(
  data: T,
  stored: { platformFeePercent: number | null; subtotalCents: number } = {
    platformFeePercent: null,
    subtotalCents: 0,
  },
): T {
  const touchesFee =
    data.platformFeePercent !== undefined ||
    data.platformFeeAmount !== undefined ||
    data.lineItems !== undefined;
  if (!touchesFee) return data;
  const percent =
    data.platformFeePercent === undefined
      ? stored.platformFeePercent
      : data.platformFeePercent;
  if (typeof percent !== "number") return data;
  const subtotalCents = data.lineItems
    ? lineItemsSubtotalCents(
        data.lineItems.map((item) => ({ amountCents: toCents(item.amount) })),
      )
    : stored.subtotalCents;
  return {
    ...data,
    platformFeeAmount: toMajor(platformFeeFromPercent(subtotalCents, percent)),
  };
}
