"use client";

import { useId } from "react";
import { Input, type InputProps } from "@/components/ui/input";
import { NAME_MAX_LENGTH } from "@/lib/name-length";

const COUNTER_FROM = NAME_MAX_LENGTH - 20;

export function NameInput({
  value = "",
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
        aria-describedby={showCounter ? counterId : undefined}
      />
      {showCounter ? (
        <p
          id={counterId}
          className="text-right text-xs tabular-nums text-muted-foreground"
        >
          {value.length}/{NAME_MAX_LENGTH}
        </p>
      ) : null}
    </>
  );
}
