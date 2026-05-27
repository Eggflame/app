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

/** Returns latest rates for `base`, lazily refreshing from frankfurter when stale (>24h). Falls back to stale row on refresh failure, or null if no rates exist. */
export async function getRatesForBase(base: string): Promise<Rates | null> {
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

/** Convert minor-unit amount between currencies. Returns null on unavailable rates so callers can hide the display rather than show a misleading value. */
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
