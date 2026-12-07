"use client";

import { format, isValid, parseISO } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import { type FocusEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useClientLocale } from "@/hooks/use-client-locale";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function toDateValue(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

interface DatePickerProps {
  id: string;
  /** A `yyyy-MM-dd` string, or `""` for no date. The same value a native date input holds. */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  clearable?: boolean;
  placeholder?: string;
  className?: string;
  "aria-invalid"?: boolean;
}

/** The one date field: a 32 px trigger that opens the themed calendar. */
export function DatePicker({
  id,
  value,
  onChange,
  onBlur,
  clearable = false,
  placeholder = "Pick a date",
  className,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const locale = useClientLocale();
  const parsed = parseISO(value);
  const date = isValid(parsed) ? parsed : undefined;
  const showClear = clearable && value !== "";

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (event.currentTarget.contains(next)) return;
    if (contentRef.current?.contains(next)) return;
    onBlur?.();
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the wrapper only listens for focus leaving its controls, the portalled calendar included
    <div
      data-slot="date-picker"
      className={cn("relative", className)}
      onBlur={handleBlur}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            id={id}
            aria-describedby={`${id}-value`}
            aria-invalid={ariaInvalid}
            className={cn(
              "flex h-(--control-height) w-full items-center gap-2 rounded-md border border-input bg-transparent px-2.5 text-left text-base shadow-xs outline-none transition-[color,box-shadow] md:text-sm dark:bg-input/11",
              "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50",
              "aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive-tint",
              showClear && "pr-8",
            )}
          >
            <CalendarIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span
              id={`${id}-value`}
              className={cn(
                "truncate tabular-nums",
                !date && "text-muted-foreground",
              )}
            >
              {date ? formatDate(date, { locale }) : placeholder}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent ref={contentRef} align="start" className="w-auto p-0">
          <Calendar
            mode="single"
            autoFocus
            selected={date}
            defaultMonth={date}
            onSelect={(selected) => {
              if (selected) onChange(toDateValue(selected));
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {showClear ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Clear date"
          className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
          onClick={() => {
            triggerRef.current?.focus();
            onChange("");
          }}
        >
          <XIcon aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
