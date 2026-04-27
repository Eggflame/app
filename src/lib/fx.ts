import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const FRANKFURTER_BASE = "https://api.frankfurter.dev/v1";
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

type Rates = Record<string, number>;

async function fetchFromFrankfurter(base: string): Promise<Rates> {
  const res = await fetch(`${FRANKFURTER_BASE}/latest?base=${base}`);
  if (!res.ok) {
    throw new Error(`Frankfurter request failed: ${res.status}`);
  }
  const json = (await res.json()) as { rates: Rates };
  return json.rates;
}

/**
 * Returns the latest rate map for `base`, refreshing from frankfurter
 * lazily when the stored row is missing or older than 24h. Falls back to
 * a stale row if a refresh fails. Returns null if no rates can be obtained.
 */
async function getRatesForBase(base: string): Promise<Rates | null> {
  const existing = await db.fxRate.findUnique({ where: { base } });
  const isFresh =
    existing && Date.now() - existing.fetchedAt.getTime() < STALE_AFTER_MS;

  if (isFresh) {
    return existing.rates as Rates;
  }

  try {
    const rates = await fetchFromFrankfurter(base);
    await db.fxRate.upsert({
      where: { base },
      create: { base, rates, fetchedAt: new Date() },
      update: { rates, fetchedAt: new Date() },
    });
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

/**
 * Convert an amount in minor units (cents) from one currency to another.
 * Returns null if rates are unavailable, so callers can choose to hide the
 * converted display rather than show a misleading equal value.
 */
export async function convertCents(
  amountMinor: number,
  from: string,
  to: string,
): Promise<number | null> {
  const fromUpper = from.toUpperCase();
  const toUpper = to.toUpperCase();
  if (fromUpper === toUpper) return amountMinor;

  const rates = await getRatesForBase(fromUpper);
  if (!rates) return null;

  const rate = rates[toUpper];
  if (!rate) {
    logger.warn({ from, to }, "FX rate not available for target currency");
    return null;
  }
  return Math.round(amountMinor * rate);
}
