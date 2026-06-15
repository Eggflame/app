"use client";

import {
  type Control,
  Controller,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { cn } from "@/lib/utils";

interface MoneyInputProps {
  value: number;
  onChange: (value: number) => void;
  onBlur?: () => void;
  name?: string;
  ref?: React.Ref<HTMLInputElement>;
  currencySymbol: string;
  placeholder?: string;
  className?: string;
}

export function MoneyInput({
  value,
  onChange,
  onBlur,
  name,
  ref,
  currencySymbol,
  placeholder = "0.00",
  className,
}: MoneyInputProps) {
  return (
    <InputGroup className="w-auto">
      <InputGroupAddon>{currencySymbol}</InputGroupAddon>
      <InputGroupInput
        type="number"
        value={value || ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? 0 : Number(e.target.value))
        }
        onBlur={onBlur}
        name={name}
        ref={ref}
        placeholder={placeholder}
        className={cn(
          "min-w-12 text-right text-sm [field-sizing:content]",
          className,
        )}
      />
    </InputGroup>
  );
}

interface MoneyInputControllerProps<T extends FieldValues>
  extends Omit<
    MoneyInputProps,
    "value" | "onChange" | "onBlur" | "name" | "ref"
  > {
  control: Control<T>;
  name: FieldPath<T>;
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
