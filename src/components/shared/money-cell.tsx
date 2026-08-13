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
  amountCents: number,
  currency: string,
  locale?: string,
): string {
  return formatCurrency(amountCents, currency, locale);
}

interface MoneyCellProps {
  amountCents: number | null | undefined;
  currency?: string;
  /**
   * Every currency present in the column (not just this row). When two of
   * them render with the same symbol, the cell adds a muted code so amounts
   * aren't misread as being in the wrong currency.
   */
  columnCurrencies?: readonly string[];
  locale?: string;
  className?: string;
}

/** Right-aligned, tabular-numeral money cell shared by every table column. */
export function MoneyCell({
  amountCents,
  currency = "EUR",
  columnCurrencies,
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

  const showCurrencyCue = columnCurrencies
    ? hasAmbiguousCurrencySymbols(columnCurrencies)
    : false;

  return (
    <div className={cn("text-right font-mono tabular-nums", className)}>
      {formatMoneyCellText(amountCents, currency, resolvedLocale)}
      {showCurrencyCue && (
        <span className="ml-1.5 text-muted-foreground text-xs">
          {currency.toUpperCase()}
        </span>
      )}
    </div>
  );
}
