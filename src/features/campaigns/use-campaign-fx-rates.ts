import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import { getCampaignFxRatesAction } from "@/features/campaigns/actions";

/**
 * Fetches FX rates for a campaign's base (brand) currency on the client.
 *
 * Pass `null` while no brand is selected. The hook refetches whenever the base
 * changes, dedupes repeat requests for the same base, and guards against stale
 * responses (a slow request for a base the user has since switched away from).
 * The returned map is `null` until rates arrive, which callers render as "—".
 */
export function useCampaignFxRates(
  baseCurrency: string | null,
): Record<string, number> | null {
  const [fxRates, setFxRates] = React.useState<Record<string, number> | null>(
    null,
  );

  const { execute } = useAction(getCampaignFxRatesAction, {
    onSuccess: ({ data, input }) => {
      if (
        baseCurrency &&
        input.base.toUpperCase() !== baseCurrency.toUpperCase()
      ) {
        return;
      }
      setFxRates(data?.rates ?? null);
    },
  });

  const fetchedBaseRef = React.useRef<string | null>(null);
  // `execute` from useAction gets a new reference each render, so it is
  // intentionally excluded from the deps. The ref guard prevents refetching a
  // base currency we've already requested.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see note above (#886)
  React.useEffect(() => {
    if (!baseCurrency) {
      fetchedBaseRef.current = null;
      setFxRates(null);
      return;
    }
    if (fetchedBaseRef.current === baseCurrency) return;
    fetchedBaseRef.current = baseCurrency;
    setFxRates(null);
    execute({ base: baseCurrency });
  }, [baseCurrency]);

  return fxRates;
}
