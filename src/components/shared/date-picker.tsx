"use client";

import { isValid, parseISO } from "date-fns";
import { type FocusEvent, type KeyboardEvent, useRef, useState } from "react";
import { CalendarIcon, CloseIcon } from "@/components/icons";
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
  /** The field label, which names the calendar dialog. */
  label: string;
  /** A `yyyy-MM-dd` string, `""` for no date, or typed text that is not a date, for the form to reject. */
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
  label,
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
  const inputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const closedFromOutside = useRef(false);
  const locale = useClientLocale();
  const parsed = parseISO(value);
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parsed) ? parsed : undefined;
  const shown = date ? formatDate(date, { locale }) : value;
  const showClear = clearable && (draft ?? value).trim() !== "";

  function set(next: string) {
    setDraft(null);
    onChange(next);
  }

  function commitDraft() {
    if (draft === null) return;
    if (draft === shown || (draft.trim() === "" && !clearable)) {
      setDraft(null);
      return;
    }
    set(parseTypedDate(draft, locale) ?? draft);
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
    // biome-ignore lint/a11y/noStaticElementInteractions: the wrapper only listens for focus leaving its controls, the portalled calendar included (#886)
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
              aria-invalid={ariaInvalid}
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
                  <CloseIcon aria-hidden="true" />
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
          aria-label={`Choose ${label}`}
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
            required
            autoFocus
            selected={date}
            defaultMonth={date}
            onSelect={(selected) => {
              set(toDateValue(selected));
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
