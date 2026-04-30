"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface FloatingFieldProps {
  label: string;
  invalid?: boolean;
  optional?: boolean;
  hint?: React.ReactNode;
  errorText?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Visual shell that adds a top-anchored label to non-Input controls (Select,
 * Combobox, etc). The label always sits at the top-left of the wrapped
 * trigger; the wrapped control should leave room with `pt-6 pb-1.5 h-auto`.
 */
export function FloatingField({
  label,
  invalid,
  optional,
  hint,
  errorText,
  className,
  children,
}: FloatingFieldProps) {
  const showInvalid = Boolean(errorText) || invalid;
  return (
    <div className={cn("w-full", className)}>
      <div className="relative">
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute left-2.5 top-1.5 z-10 select-none text-xs text-muted-foreground/80 leading-none",
            showInvalid && "text-destructive",
          )}
        >
          {label}
          {optional ? (
            <span className="ml-1.5 text-muted-foreground/60">Optional</span>
          ) : null}
        </span>
        {children}
      </div>
      {errorText ? (
        <p className="mt-1 text-xs text-destructive">{errorText}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
