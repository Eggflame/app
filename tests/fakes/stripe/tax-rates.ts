import { asBoolean, asString, asStringRecord } from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { RouteHandlers } from "../service";
import { stripeAccountHeader } from "../service";
import { invalidRequest, list, nowInSeconds, ok } from "./shared";
import type { StripeStore } from "./store";

/** Tax rates, scoped to `account: null` for the platform or a connected account id. */

export interface TaxRateRecord {
  id: string;
  account: string | null;
  active: boolean;
  display_name: string;
  percentage: number;
  inclusive: boolean;
  country: string | null;
  jurisdiction: string | null;
  tax_type: string | null;
  metadata: Record<string, string>;
  created: number;
}

type TaxRateRoutes = RouteHandlers<
  typeof STRIPE_ROUTES.listTaxRates | typeof STRIPE_ROUTES.createTaxRate
>;

export function taxRatesById(
  store: StripeStore,
  ids: string[],
): TaxRateRecord[] {
  return ids.flatMap((id) => {
    const rate = store.taxRates.get(id);
    return rate ? [rate] : [];
  });
}

export function unknownTaxRateId(
  store: StripeStore,
  ids: string[],
): string | undefined {
  return ids.find((id) => !store.taxRates.has(id));
}

export function serializeTaxRate(rate: TaxRateRecord): Record<string, unknown> {
  return {
    id: rate.id,
    object: "tax_rate",
    active: rate.active,
    country: rate.country,
    created: rate.created,
    description: null,
    display_name: rate.display_name,
    effective_percentage: null,
    flat_amount: null,
    inclusive: rate.inclusive,
    jurisdiction: rate.jurisdiction,
    jurisdiction_level: null,
    livemode: false,
    metadata: rate.metadata,
    percentage: rate.percentage,
    rate_type: "percentage",
    state: null,
    tax_type: rate.tax_type,
  };
}

export function taxRateRoutes(store: StripeStore): TaxRateRoutes {
  return {
    [STRIPE_ROUTES.listTaxRates]: (request) => {
      const account = stripeAccountHeader(request);
      const active = asBoolean(request.input.active);
      const inclusive = asBoolean(request.input.inclusive);

      const rates = [...store.taxRates.values()].filter((rate) => {
        if (rate.account !== account) return false;
        if (active !== undefined && rate.active !== active) return false;
        if (inclusive !== undefined && rate.inclusive !== inclusive) {
          return false;
        }
        return true;
      });

      return ok(list(rates.map(serializeTaxRate), "/v1/tax_rates"));
    },

    [STRIPE_ROUTES.createTaxRate]: (request) => {
      const displayName = asString(request.input.display_name);
      const percentage = Number(request.input.percentage);
      const inclusive = asBoolean(request.input.inclusive);

      if (!displayName) {
        return invalidRequest("Missing required param: display_name.");
      }
      if (Number.isNaN(percentage)) {
        return invalidRequest("Missing required param: percentage.");
      }
      if (inclusive === undefined) {
        return invalidRequest("Missing required param: inclusive.");
      }

      const rate: TaxRateRecord = {
        id: store.nextId("txr"),
        account: stripeAccountHeader(request),
        active: asBoolean(request.input.active) ?? true,
        display_name: displayName,
        percentage,
        inclusive,
        country: asString(request.input.country) ?? null,
        jurisdiction: asString(request.input.jurisdiction) ?? null,
        tax_type: asString(request.input.tax_type) ?? null,
        metadata: asStringRecord(request.input.metadata),
        created: nowInSeconds(),
      };
      store.taxRates.set(rate.id, rate);

      return ok(serializeTaxRate(rate));
    },
  };
}
