"use client";

import { Placeholder } from "@/components/shared/placeholder";
import { useClientLocale } from "@/hooks/use-client-locale";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

/** True when a column's rows span more than one currency, so a per-row cue is needed. */
export function hasMixedCurrencies(currencies: readonly string[]): boolean {
  return new Set(currencies.map((c) => c.toUpperCase())).size > 1;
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
   * Every currency present in the column (not just this row). When it mixes
   * more than one, the cell shows the currency code so amounts aren't
   * misread as all being in the same currency.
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
    ? hasMixedCurrencies(columnCurrencies)
    : false;

  return (
    <div className={cn("text-right font-mono tabular-nums", className)}>
      {showCurrencyCue && (
        <span className="mr-1.5 text-muted-foreground text-xs">
          {currency.toUpperCase()}
        </span>
      )}
      {formatMoneyCellText(amountCents, currency, resolvedLocale)}
    </div>
  );
}
