"use client";

import { useState } from "react";
import {
  type Control,
  Controller,
  type FieldPathByValue,
  type FieldValues,
} from "react-hook-form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { MAX_AMOUNT_CENTS, type Major, parseMajor, toCents } from "@/lib/money";
import { cn } from "@/lib/utils";

const MONEY_TEXT = /^\d*\.?\d{0,2}$/;

function decimalsPadding(raw: string) {
  if (raw === "") return "";
  const dot = raw.indexOf(".");
  if (dot === -1) return ".00";
  return "0".repeat(2 - (raw.length - dot - 1));
}

function groupThousands(raw: string) {
  const [int = "", frac] = raw.split(".");
  const grouped =
    int === ""
      ? ""
      : Number(int).toLocaleString(undefined, { useGrouping: true });
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}

interface MoneyInputProps {
  value: Major;
  onChange: (value: Major) => void;
  onBlur?: () => void;
  name?: string;
  ref?: React.Ref<HTMLInputElement>;
  currencySymbol: string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}

export function MoneyInput({
  value,
  onChange,
  onBlur,
  name,
  ref,
  currencySymbol,
  className,
  disabled,
  "aria-label": ariaLabel,
}: MoneyInputProps) {
  const [raw, setRaw] = useState(() => (value ? String(value) : ""));
  const [prevValue, setPrevValue] = useState(value);
  const [focused, setFocused] = useState(false);
  if (value !== prevValue) {
    setPrevValue(value);
    if ((Number(raw) || 0) !== value) setRaw(value ? String(value) : "");
  }
  const padding = decimalsPadding(raw);
  return (
    <InputGroup className={cn("w-auto", className)} data-disabled={disabled}>
      <InputGroupAddon>{currencySymbol}</InputGroupAddon>
      <InputGroupInput
        type="text"
        inputMode="decimal"
        value={focused ? raw : groupThousands(raw)}
        onChange={(e) => {
          const next = e.target.value.replace(",", ".");
          if (!MONEY_TEXT.test(next)) return;
          const cents = toCents(parseMajor(next));
          if (cents > MAX_AMOUNT_CENTS && cents > toCents(parseMajor(raw)))
            return;
          setRaw(next);
          onChange(parseMajor(next));
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        name={name}
        ref={ref}
        aria-label={ariaLabel}
        disabled={disabled}
        placeholder="0.00"
        className={cn(
          "w-auto flex-none field-sizing-content text-right text-sm tabular-nums",
          padding && "pr-0!",
        )}
      />
      {padding && (
        <InputGroupAddon
          align="inline-end"
          className="pr-2.5 font-normal tabular-nums text-muted-foreground"
        >
          {padding}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

interface MoneyInputControllerProps<T extends FieldValues>
  extends Omit<
    MoneyInputProps,
    "value" | "onChange" | "onBlur" | "name" | "ref"
  > {
  control: Control<T>;
  name: FieldPathByValue<T, Major | undefined>;
}

export function MoneyInputController<T extends FieldValues>({
  control,
  name,
  ...props
}: MoneyInputControllerProps<T>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <MoneyInput
          {...props}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          name={field.name}
          ref={field.ref}
        />
      )}
    />
  );
}
