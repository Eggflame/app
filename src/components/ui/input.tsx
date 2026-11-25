import type * as React from "react";

import { cn } from "@/lib/utils";

interface InputProps extends React.ComponentProps<"input"> {
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
}

const baseInputClasses =
  "h-(--control-height) rounded-md border border-input dark:bg-input/30 bg-transparent px-2.5 py-1 text-base shadow-xs transition-[color,box-shadow] file:h-7 file:text-sm file:font-medium md:text-sm file:text-foreground placeholder:text-muted-foreground w-full min-w-0 outline-none file:inline-flex file:border-0 file:bg-transparent disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 aria-invalid:ring-[3px] [&::-webkit-outer-spin-button]:[-webkit-appearance:none] [&::-webkit-outer-spin-button]:m-0 [&::-webkit-inner-spin-button]:[-webkit-appearance:none] [&::-webkit-inner-spin-button]:m-0 [&[type=number]]:[-moz-appearance:textfield]";

function Input({
  className,
  type,
  startAdornment,
  endAdornment,
  ...props
}: InputProps) {
  if (!startAdornment && !endAdornment) {
    return (
      <input
        type={type}
        data-slot="input"
        className={cn(baseInputClasses, className)}
        {...props}
      />
    );
  }

  return (
    <div
      data-slot="input-group"
      className={cn(
        "flex h-(--control-height) w-full items-stretch rounded-md border border-input dark:bg-input/30 bg-transparent text-base md:text-sm shadow-xs transition-[color,box-shadow] overflow-hidden",
        "focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-2",
        "has-[input[aria-invalid=true]]:border-destructive has-[input[aria-invalid=true]]:ring-destructive/20 dark:has-[input[aria-invalid=true]]:ring-destructive/40 has-[input[aria-invalid=true]]:ring-[3px]",
        "has-[input:disabled]:pointer-events-none has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-50",
        className,
      )}
    >
      {startAdornment ? (
        <div className="flex select-none items-center pl-2.5 pr-1.5 text-sm text-muted-foreground border-r border-input/60">
          {startAdornment}
        </div>
      ) : null}
      <input
        type={type}
        data-slot="input"
        className={cn(
          "flex-1 min-w-0 bg-transparent px-2.5 py-1 outline-none placeholder:text-muted-foreground",
          "[&::-webkit-outer-spin-button]:[-webkit-appearance:none] [&::-webkit-outer-spin-button]:m-0 [&::-webkit-inner-spin-button]:[-webkit-appearance:none] [&::-webkit-inner-spin-button]:m-0 [&[type=number]]:[-moz-appearance:textfield]",
        )}
        {...props}
      />
      {endAdornment ? (
        <div className="flex select-none items-center pr-2.5 pl-1.5 text-sm text-muted-foreground border-l border-input/60">
          {endAdornment}
        </div>
      ) : null}
    </div>
  );
}

export type { InputProps };
export { Input };
