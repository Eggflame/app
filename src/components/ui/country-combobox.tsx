"use client";

import * as React from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { COUNTRIES, type CountryOption, getCountry } from "@/lib/countries";
import { cn } from "@/lib/utils";

interface CountryComboboxProps {
  value?: string;
  onChange?: (code: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  items?: CountryOption[];
}

export function CountryCombobox({
  value,
  onChange,
  placeholder = "Country",
  disabled,
  invalid,
  className,
  items = COUNTRIES,
}: CountryComboboxProps) {
  const [query, setQuery] = React.useState("");
  const selected = value ? getCountry(value) : undefined;

  return (
    <Combobox
      items={items}
      itemToStringValue={(c: CountryOption) => c.code}
      itemToStringLabel={(c: CountryOption) =>
        `${c.flag} ${c.name} (${c.code})`
      }
      value={selected ?? null}
      onValueChange={(v) => onChange?.(v ? v.code : "")}
      inputValue={query}
      onInputValueChange={setQuery}
    >
      <ComboboxInput
        disabled={disabled}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        className={cn(className)}
      />
      <ComboboxContent>
        <ComboboxList>
          {(country: CountryOption) => (
            <ComboboxItem key={country.code} value={country}>
              <span className="mr-2 text-base">{country.flag}</span>
              <span>{country.name}</span>
              <span className="ml-1.5 text-muted-foreground text-xs">
                ({country.code})
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>No countries match.</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
}
