import { getFxRate, upsertFxRate } from "@/features/fx/db";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import { logger } from "@/lib/logger";
import type { Cents } from "@/lib/money";

const FRANKFURTER_BASE = "https://api.frankfurter.dev/v1";
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

type Rates = Record<string, number>;

async function fetchFromFrankfurter(base: string): Promise<Rates> {
  const res = await fetch(`${FRANKFURTER_BASE}/latest?base=${base}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Frankfurter request failed: ${res.status}`);
  }
  const json = (await res.json()) as { rates: Rates };
  return json.rates;
}

/** Returns latest rates for `base`, lazily refreshing from frankfurter when stale (>24h). Falls back to stale row on refresh failure, or null if no rates exist. */
export async function getRatesForBase(base: string): Promise<Rates | null> {
  const existing = await getFxRate(base);
  const isFresh =
    existing && Date.now() - existing.fetchedAt.getTime() < STALE_AFTER_MS;

  if (isFresh) {
    return existing.rates as Rates;
  }

  try {
    const rates = await fetchFromFrankfurter(base);
    await upsertFxRate(base, rates);
    return rates;
  } catch (error) {
    if (existing) {
      logger.warn(
        { error, base, fetchedAt: existing.fetchedAt },
        "FX refresh failed, falling back to stale rates",
      );
      return existing.rates as Rates;
    }
    logger.warn(
      { error, base },
      "FX refresh failed and no stored rates available",
    );
    return null;
  }
}

/** Convert minor-unit amount between currencies, fetching rates as needed. Returns null on same currency or unavailable rates so callers can hide the display rather than show a misleading value. */
export async function convertBetweenCurrencies(
  amountMinor: Cents,
  from: string,
  to: string,
): Promise<Cents | null> {
  const rates = await getRatesForBase(from.toUpperCase());
  const rate = rates?.[to.toUpperCase()] ?? null;
  if (rates && rate == null && from.toUpperCase() !== to.toUpperCase()) {
    logger.warn({ from, to }, "FX rate not available for target currency");
  }
  return estimateInCreatorCurrency(amountMinor, from, to, rate);
}
