import { type Cents, convertCents } from "@/lib/money";

/**
 * Whether to show a converted estimate, and what it is, in minor units.
 * Returns null when the creator currency matches the campaign currency (no
 * estimate needed) or when no rate is available (hide rather than mislead).
 * This is the single home for the show/hide rule and the conversion math.
 *
 * Pure and client-safe: lives apart from `@/lib/fx` so client components can
 * import it without dragging in the server-only Prisma db layer.
 */
export function estimateInCreatorCurrency(
  amountMinor: Cents,
  campaignCurrency: string,
  creatorCurrency: string,
  rate: number | null,
): Cents | null {
  if (creatorCurrency.toUpperCase() === campaignCurrency.toUpperCase()) {
    return null;
  }
  if (rate == null) return null;
  return convertCents(amountMinor, rate);
}
