import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

/**
 * Thin wrapper around Stripe's FX Quotes API
 * (https://stripe.com/docs/connect/fx-quotes), which is not yet typed in
 * the SDK we pin. We expose a narrow contract so the payout-release
 * action stays testable: tests stub `createFxQuote` and assert the
 * downstream Transfer math.
 *
 * Pattern reference (per PRD #87): Dub's `create-fx-quote.ts` —
 * `from_currency` is what we hold, `to_currency` is what we want, and we
 * lock the rate before calling `transfers.create` with the resulting
 * `fx_quote` id.
 */

export type FxQuote = {
  id: string;
  rate: number;
  fromCurrency: string;
  toCurrency: string;
  /** Unix seconds — when the quoted rate stops being valid. */
  expiresAt: number | null;
};

type StripeFxQuotesResource = {
  create: (
    params: {
      from_currency: string;
      to_currencies: string[];
      lock_duration?: "none" | "five_minutes" | "hour" | "day";
    },
    opts?: { idempotencyKey?: string },
  ) => Promise<{
    id: string;
    rates: Record<string, { exchange_rate: number }>;
    expires_at?: number | null;
  }>;
};

function getFxQuotesResource(): StripeFxQuotesResource {
  // The 2026-03-25 dahlia API ships FX Quotes; the typed surface lags.
  // Cast through unknown so we don't have to widen the @types/stripe pin
  // just for one preview API.
  const resource = (stripe as unknown as { fxQuotes?: StripeFxQuotesResource })
    .fxQuotes;
  if (!resource) {
    throw new Error(
      "Stripe FX Quotes resource is unavailable on the configured Stripe SDK",
    );
  }
  return resource;
}

/**
 * Lock an FX rate for `from → to` for `lockDuration`. Returns the quote
 * id (passed to `transfers.create` as `fx_quote`) plus the rate so we
 * can compute the EUR/creator-currency amounts deterministically.
 */
export async function createFxQuote({
  fromCurrency,
  toCurrency,
  lockDuration = "hour",
  idempotencyKey,
}: {
  fromCurrency: string;
  toCurrency: string;
  lockDuration?: "none" | "five_minutes" | "hour" | "day";
  idempotencyKey: string;
}): Promise<FxQuote> {
  const from = fromCurrency.toLowerCase();
  const to = toCurrency.toLowerCase();
  if (from === to) {
    // No quote needed — return a synthetic 1:1 sentinel so callers have a
    // uniform interface. We don't persist this id; downstream code branches
    // on the synthetic prefix when needed for traceability.
    return {
      id: `synthetic_passthrough_${from}`,
      rate: 1,
      fromCurrency: from,
      toCurrency: to,
      expiresAt: null,
    };
  }

  const resource = getFxQuotesResource();
  const quote = await resource.create(
    {
      from_currency: from,
      to_currencies: [to],
      lock_duration: lockDuration,
    },
    { idempotencyKey },
  );

  const target = quote.rates?.[to];
  if (!target || typeof target.exchange_rate !== "number") {
    logger.error(
      { quoteId: quote.id, from, to, rates: quote.rates },
      "Stripe FX Quote response missing the requested currency",
    );
    throw new Error(
      `Stripe FX Quote ${quote.id} did not return a rate for ${to}`,
    );
  }

  return {
    id: quote.id,
    rate: target.exchange_rate,
    fromCurrency: from,
    toCurrency: to,
    expiresAt: quote.expires_at ?? null,
  };
}

/** True for the synthetic same-currency quote returned above. */
export function isSyntheticFxQuote(quote: FxQuote): boolean {
  return quote.id.startsWith("synthetic_passthrough_");
}
