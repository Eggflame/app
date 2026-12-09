import { lineItemsSubtotalCents } from "@/features/campaigns/invoice-totals";
import {
  type Cents,
  type Major,
  roundedShareCents,
  sumCents,
  toCents,
  toMajor,
} from "@/lib/money";

export const DEFAULT_PLATFORM_FEE_PERCENT = 25;

const PERCENT_TEXT = /^\d{0,3}(\.\d{0,2})?$/;

export function percentFromText(text: string): number | null {
  if (!PERCENT_TEXT.test(text)) return null;
  const percent = text === "" || text === "." ? 0 : Number(text);
  return percent > 100 ? null : percent;
}

export function platformFeeFromPercent(
  subtotalCents: Cents,
  percent: number,
): Cents {
  // biome-ignore lint/plugin: percent to basis points, not a unit conversion
  const basisPoints = Math.round(percent * 100);
  return roundedShareCents(subtotalCents, basisPoints, 10_000);
}

export function platformFeeFieldsDisabled({
  percent,
  amountCents,
}: {
  percent: number | null;
  amountCents: Cents;
}): { percent: boolean; amount: boolean } {
  return {
    percent: percent === null && amountCents > 0,
    amount: percent !== null,
  };
}

export function platformFeeAmountAfterPercentChange(
  percent: number | null,
  amountCents: Cents,
): Cents {
  return percent === null ? sumCents() : amountCents;
}

export function platformFeeCents({
  subtotalCents,
  platformFeePercent,
  platformFeeAmount,
}: {
  subtotalCents: Cents;
  platformFeePercent: number | null | undefined;
  platformFeeAmount: Cents;
}): Cents {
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
    platformFeeAmount?: Major;
    lineItems?: { amount: Major }[];
  },
>(
  data: T,
  stored: { platformFeePercent: number | null; subtotalCents: Cents } = {
    platformFeePercent: null,
    subtotalCents: sumCents(),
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
