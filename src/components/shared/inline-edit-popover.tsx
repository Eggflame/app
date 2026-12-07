"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";

/** Save is only enabled once the trimmed draft differs from the saved value and isn't empty. */
export function canSaveInlineEdit(value: string, draft: string): boolean {
  const trimmed = draft.trim();
  return trimmed !== "" && trimmed !== value;
}

export function InlineEditPopover({
  title,
  ariaLabel,
  value,
  multiline = false,
  placeholder,
  trigger,
  validate,
  onSave,
}: {
  title: string;
  ariaLabel: string;
  value: string;
  multiline?: boolean;
  placeholder?: string;
  trigger?: React.ReactNode;
  validate?: (value: string) => string | null;
  onSave: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const canSave = canSaveInlineEdit(value, draft);

  const updateDraft = (next: string) => {
    setDraft(next);
    setError(null);
  };

  const save = () => {
    if (!canSave) return;
    const trimmed = draft.trim();
    const message = validate?.(trimmed) ?? null;
    if (message) {
      setError(message);
      return;
    }
    onSave(trimmed);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) updateDraft(value);
      }}
    >
      <PopoverTrigger asChild>
        {trigger ?? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={ariaLabel}
            className="-my-2 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <Pencil className="size-3.5" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-xl shadow-lg">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            {title}
          </h2>
          {multiline ? (
            <Textarea
              aria-label={title}
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              rows={3}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  save();
                }
              }}
              className="resize-none"
            />
          ) : (
            <Input
              aria-label={title}
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              placeholder={placeholder}
              aria-invalid={error !== null}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
          {error && <FieldError className="-mt-1 text-xs">{error}</FieldError>}
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!canSave}>
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
