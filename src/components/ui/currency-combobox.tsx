"use client";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  CURRENCIES,
  type CurrencyOption,
  getCurrency,
} from "@/config/currencies";
import { cn } from "@/lib/utils";

interface CurrencyComboboxProps {
  id?: string;
  value?: string;
  onChange?: (code: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  items?: CurrencyOption[];
}

export function CurrencyCombobox({
  id,
  value,
  onChange,
  placeholder = "Currency",
  disabled,
  invalid,
  className,
  items = CURRENCIES,
}: CurrencyComboboxProps) {
  const selected = value ? getCurrency(value) : undefined;

  return (
    <Combobox
      items={items}
      itemToStringValue={(c: CurrencyOption) => c.code}
      itemToStringLabel={(c: CurrencyOption) =>
        `${c.symbol}  ${c.name} · ${c.code}`
      }
      value={selected ?? null}
      onValueChange={(v) => onChange?.(v ? v.code : "")}
    >
      <ComboboxInput
        id={id}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        className={cn(className)}
      />
      <ComboboxContent>
        <ComboboxList>
          {(currency: CurrencyOption) => (
            <ComboboxItem key={currency.code} value={currency}>
              <span className="mr-2 font-mono">{currency.symbol}</span>
              <span>{currency.name}</span>
              <span className="ml-1.5 text-muted-foreground text-xs">
                ({currency.code})
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>No currencies match.</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
}
