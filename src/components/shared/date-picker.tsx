"use client";

import { isValid, parseISO } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import { type FocusEvent, type KeyboardEvent, useRef, useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useClientLocale } from "@/hooks/use-client-locale";
import { formatDate } from "@/lib/format";
import { parseTypedDate, toDateValue } from "./date-text";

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

/** The one date field: a text input with a calendar button that opens the themed calendar. */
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
  const [draft, setDraft] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const closedFromOutside = useRef(false);
  const locale = useClientLocale();
  const parsed = parseISO(value);
  const date = isValid(parsed) ? parsed : undefined;
  const shown = date ? formatDate(date, { locale }) : "";
  const showClear = clearable && value !== "";

  function set(next: string) {
    setDraft(null);
    setUnreadable(false);
    onChange(next);
  }

  function commitDraft() {
    if (draft === null) return;
    if (draft === shown || (draft.trim() === "" && !clearable)) {
      setDraft(null);
      setUnreadable(false);
      return;
    }
    const typed = parseTypedDate(draft, locale);
    if (typed === null) setUnreadable(true);
    else set(typed);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      commitDraft();
      setOpen(true);
    }
    if (event.key === "Enter" && draft !== null) {
      event.preventDefault();
      commitDraft();
    }
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (event.currentTarget.contains(next)) return;
    if (contentRef.current?.contains(next)) return;
    onBlur?.();
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the wrapper only listens for focus leaving its controls, the portalled calendar included
    <div data-slot="date-picker" className={className} onBlur={handleBlur}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <InputGroup className="has-[[data-slot=input-group-control]:focus-visible]:ring-2">
            <InputGroupInput
              ref={inputRef}
              id={id}
              type="text"
              autoComplete="off"
              placeholder={placeholder}
              aria-invalid={ariaInvalid || unreadable || undefined}
              className="tabular-nums"
              value={draft ?? shown}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitDraft}
              onKeyDown={handleKeyDown}
            />
            <InputGroupAddon align="inline-end" className="gap-0.5">
              {showClear ? (
                <InputGroupButton
                  size="icon-xs"
                  aria-label="Clear date"
                  onClick={() => {
                    inputRef.current?.focus();
                    set("");
                  }}
                >
                  <XIcon aria-hidden="true" />
                </InputGroupButton>
              ) : null}
              <PopoverTrigger asChild>
                <InputGroupButton size="icon-xs" aria-label="Open calendar">
                  <CalendarIcon aria-hidden="true" />
                </InputGroupButton>
              </PopoverTrigger>
            </InputGroupAddon>
          </InputGroup>
        </PopoverAnchor>
        <PopoverContent
          ref={contentRef}
          align="start"
          className="w-auto p-0"
          onInteractOutside={() => {
            closedFromOutside.current = true;
          }}
          onCloseAutoFocus={(event) => {
            if (!closedFromOutside.current) {
              event.preventDefault();
              inputRef.current?.focus();
            }
            closedFromOutside.current = false;
          }}
        >
          <Calendar
            mode="single"
            autoFocus
            selected={date}
            defaultMonth={date}
            onSelect={(selected) => {
              if (selected) set(toDateValue(selected));
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
