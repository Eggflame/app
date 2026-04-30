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
    { label, optional, hint, errorText, className, id, value, ...props },
    ref,
  ) {
    const reactId = React.useId();
    const inputId = id ?? reactId;
    const invalid = Boolean(errorText) || props["aria-invalid"];

    return (
      <div className={cn("relative w-full", className)}>
        <Input
          id={inputId}
          ref={ref}
          value={value}
          aria-invalid={invalid || undefined}
          placeholder=" "
          className={cn(
            "peer h-14 pt-5 pb-1.5 placeholder-shown:pt-3.5 placeholder-shown:pb-3.5",
          )}
          {...props}
        />
        <label
          htmlFor={inputId}
          className={cn(
            "pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 origin-left text-muted-foreground transition-all duration-150",
            // Empty + unfocused → label sits as placeholder
            "peer-placeholder-shown:text-base peer-placeholder-shown:md:text-sm peer-placeholder-shown:translate-y-[-50%]",
            // Focused or filled → float up
            "peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-xs",
            "peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-xs",
            invalid && "text-destructive",
          )}
        >
          {label}
          {optional ? (
            <span className="ml-1.5 text-muted-foreground/70">Optional</span>
          ) : null}
        </label>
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
