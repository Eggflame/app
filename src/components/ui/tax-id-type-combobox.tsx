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
  getTaxIdType,
  TAX_ID_TYPES,
  type TaxIdTypeOption,
} from "@/config/tax-id-types";
import { cn } from "@/lib/utils";

interface TaxIdTypeComboboxProps {
  id?: string;
  value?: string;
  onChange?: (code: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  items?: TaxIdTypeOption[];
}

export function TaxIdTypeCombobox({
  id,
  value,
  onChange,
  placeholder = "Tax ID type",
  disabled,
  invalid,
  className,
  items = TAX_ID_TYPES,
}: TaxIdTypeComboboxProps) {
  const selected = value ? getTaxIdType(value) : undefined;

  return (
    <Combobox
      items={items}
      itemToStringValue={(t: TaxIdTypeOption) => t.code}
      itemToStringLabel={(t: TaxIdTypeOption) => `${t.flag}  ${t.label}`}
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
          {(t: TaxIdTypeOption) => (
            <ComboboxItem key={t.code} value={t}>
              <span className="mr-2 text-base">{t.flag}</span>
              <span>{t.label}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>No tax ID types match.</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
}
