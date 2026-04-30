"use client";

import * as React from "react";
import { Input, type InputProps } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface FloatingInputProps extends Omit<InputProps, "placeholder"> {
  label: string;
  optional?: boolean;
  hint?: React.ReactNode;
  errorText?: string;
}

const FloatingInput = React.forwardRef<HTMLInputElement, FloatingInputProps>(
  function FloatingInput(
    { label, optional, hint, errorText, className, id, ...props },
    ref,
  ) {
    const reactId = React.useId();
    const inputId = id ?? reactId;
    const invalid = Boolean(errorText) || props["aria-invalid"];

    return (
      <div className={cn("w-full", className)}>
        <div
          className={cn(
            "relative rounded-md border border-input bg-transparent dark:bg-input/30 shadow-xs transition-[color,box-shadow]",
            "focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-2",
            invalid &&
              "border-destructive ring-destructive/20 dark:ring-destructive/40 ring-[3px] focus-within:border-destructive",
          )}
        >
          <label
            htmlFor={inputId}
            className={cn(
              "absolute left-2.5 top-1.5 select-none text-xs text-muted-foreground/80 leading-none",
              invalid && "text-destructive",
            )}
          >
            {label}
            {optional ? (
              <span className="ml-1.5 text-muted-foreground/60">Optional</span>
            ) : null}
          </label>
          <Input
            id={inputId}
            ref={ref}
            aria-invalid={invalid || undefined}
            className={cn(
              "h-auto border-0 bg-transparent px-2.5 pt-6 pb-1.5 shadow-none",
              "focus-visible:ring-0 focus-visible:border-0",
              "dark:bg-transparent",
            )}
            {...props}
          />
        </div>
        {errorText ? (
          <p className="mt-1 text-xs text-destructive">{errorText}</p>
        ) : hint ? (
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </div>
    );
  },
);

export { FloatingInput };
export type { FloatingInputProps };
