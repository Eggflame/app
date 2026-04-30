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
import { COUNTRIES, getCountry } from "@/lib/countries";
import { cn } from "@/lib/utils";

interface CountryComboboxProps {
  value?: string;
  onChange?: (code: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
}

export function CountryCombobox({
  value,
  onChange,
  placeholder = "Country",
  disabled,
  invalid,
  className,
}: CountryComboboxProps) {
  const [query, setQuery] = React.useState("");
  const selected = value ? getCountry(value) : undefined;

  return (
    <Combobox
      items={COUNTRIES}
      itemToStringValue={(c: (typeof COUNTRIES)[number]) => c.code}
      itemToStringLabel={(c: (typeof COUNTRIES)[number]) => c.name}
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
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>No countries match.</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
}

type CountryOption = (typeof COUNTRIES)[number];
