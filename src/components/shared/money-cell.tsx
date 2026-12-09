"use client";

import { Placeholder } from "@/components/shared/placeholder";
import { getCurrencySymbol } from "@/config/currencies";
import { useClientLocale } from "@/hooks/use-client-locale";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * True when a column mixes currencies whose symbols collide (e.g. USD and
 * CAD both render as "$"). The symbol alone already disambiguates most
 * currency mixes (EUR's "€" vs. USD's "$"), so a code cue would just be
 * noise; it only earns its place once two currencies would otherwise look
 * identical.
 */
export function hasAmbiguousCurrencySymbols(
  currencies: readonly string[],
): boolean {
  const codes = new Set(currencies.map((c) => c.toUpperCase()));
  const symbols = new Set([...codes].map((code) => getCurrencySymbol(code)));
  return symbols.size < codes.size;
}

export function formatMoneyCellText(
  amountCents: Parameters<typeof formatCurrency>[0],
  currency: string,
  locale?: string,
): string {
  return formatCurrency(amountCents, currency, locale);
}

interface MoneyCellProps {
  amountCents: Parameters<typeof formatCurrency>[0] | null | undefined;
  currency?: string;
  /**
   * True when the column mixes currencies whose symbols collide (e.g. USD and
   * CAD both render as "$"). Adds a muted currency code next to the amount so
   * it isn't misread as being in the wrong currency. Computed once per
   * column, not per row, via `hasAmbiguousCurrencySymbols`.
   */
  showCurrencyCode?: boolean;
  locale?: string;
  className?: string;
}

/**
 * Right-aligned, tabular-numeral money cell shared by every table column.
 * Null means "no amount exists" and renders a placeholder; zero is a real
 * amount and renders as a faint formatted zero so columns stay scannable.
 */
export function MoneyCell({
  amountCents,
  currency = "EUR",
  showCurrencyCode = false,
  locale,
  className,
}: MoneyCellProps) {
  const resolvedLocale = useClientLocale(locale);

  if (amountCents == null) {
    return (
      <div className={cn("text-right font-mono tabular-nums", className)}>
        <Placeholder tone="muted" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "text-right font-mono tabular-nums @max-[40rem]:text-xs",
        amountCents === 0 && "text-muted-foreground",
        className,
      )}
    >
      {formatMoneyCellText(amountCents, currency, resolvedLocale)}
      {showCurrencyCode && (
        <span className="ml-1.5 text-muted-foreground text-xs">
          {currency.toUpperCase()}
        </span>
      )}
    </div>
  );
}
