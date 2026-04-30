import type * as React from "react";

import { Input, type InputProps } from "@/components/ui/input";

const SYMBOLS: Record<string, string> = {
  EUR: "€",
  USD: "$",
  GBP: "£",
  JPY: "¥",
  CHF: "CHF",
  CAD: "$",
  AUD: "$",
  TRY: "₺",
  BRL: "R$",
  ARS: "$",
};

function getCurrencySymbol(code: string): string {
  const upper = code?.toUpperCase();
  if (SYMBOLS[upper]) return SYMBOLS[upper];
  try {
    const parts = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: upper,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? upper;
  } catch {
    return upper;
  }
}

interface MoneyInputProps extends Omit<InputProps, "type" | "startAdornment"> {
  currency: string;
}

function MoneyInput({
  currency,
  placeholder = "0.00",
  inputMode = "decimal",
  step = "0.01",
  className,
  ...props
}: MoneyInputProps) {
  return (
    <Input
      type="number"
      inputMode={inputMode}
      step={step}
      placeholder={placeholder}
      className={className}
      startAdornment={
        <span className="font-medium tabular-nums">
          {getCurrencySymbol(currency)}
        </span>
      }
      {...props}
    />
  );
}

export { MoneyInput };
