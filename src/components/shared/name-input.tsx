"use client";

import { useId } from "react";
import { Input, type InputProps } from "@/components/ui/input";
import { NAME_MAX_LENGTH } from "@/lib/name-length";

const COUNTER_FROM = NAME_MAX_LENGTH - 20;

export function NameInput({
  value = "",
  "aria-describedby": describedBy,
  ...props
}: InputProps & { value?: string }) {
  const counterId = useId();
  const showCounter = value.length >= COUNTER_FROM;
  return (
    <>
      <Input
        {...props}
        value={value}
        maxLength={NAME_MAX_LENGTH}
        aria-describedby={
          [describedBy, showCounter && counterId].filter(Boolean).join(" ") ||
          undefined
        }
      />
      <p
        id={counterId}
        aria-live="polite"
        className={
          showCounter
            ? "text-right text-xs tabular-nums text-muted-foreground"
            : "sr-only"
        }
      >
        {showCounter ? (
          <>
            <span aria-hidden="true">
              {value.length}/{NAME_MAX_LENGTH}
            </span>
            <span className="sr-only">
              {value.length} of {NAME_MAX_LENGTH} characters
            </span>
          </>
        ) : null}
      </p>
    </>
  );
}
