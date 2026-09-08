"use client";

import { endOfDay } from "date-fns";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { InlineEditPopover } from "@/components/shared/inline-edit-popover";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  adminCreateTrackedLinkAction,
  adminEditTrackedLinkDestinationAction,
  adminSetTrackedLinkExpiryAction,
} from "@/features/deliverables/actions";
import { trackedLinkDestinationSchema } from "@/features/deliverables/schema";
import type { TrackedLinkSummary } from "@/features/deliverables/tracked-link";
import {
  clicksCountLabel,
  type DeliverableClicks,
  deliverableClicksLabel,
} from "@/features/deliverables/tracked-link-clicks";
import { formatDate } from "@/lib/format";
import { LabeledRow } from "./labeled-row";

/**
 * next-safe-action fires `onError` for validation failures too, with
 * `serverError` undefined, so a rejected destination would otherwise surface as
 * the generic fallback toast instead of the schema's own message.
 */
function validateDestination(value: string): string | null {
  const result =
    trackedLinkDestinationSchema.shape.destinationUrl.safeParse(value);
  return result.success ? null : (result.error.issues[0]?.message ?? null);
}

export function firstValidationMessage(errors: unknown): string | null {
  if (typeof errors !== "object" || errors === null) return null;
  for (const value of Object.values(errors as Record<string, unknown>)) {
    if (Array.isArray(value)) {
      const message = value.find((entry) => typeof entry === "string");
      if (typeof message === "string") return message;
      continue;
    }
    const nested = firstValidationMessage(value);
    if (nested) return nested;
  }
  return null;
}

export function TrackedLink({
  deliverableId,
  creatorName,
  link,
  clicks,
}: {
  deliverableId: string;
  creatorName: string;
  link: TrackedLinkSummary | null;
  clicks: DeliverableClicks;
}) {
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const create = useAction(adminCreateTrackedLinkAction, {
    onSuccess: () => {
      setDraft("");
      toast.success("Short link minted");
    },
    onError: ({ error }) => {
      const message = firstValidationMessage(error.validationErrors);
      if (message) {
        setDraftError(message);
        return;
      }
      toast.error(error.serverError ?? "Failed to mint the short link");
    },
  });

  // The minted link is kept from the action result so the row flips over
  // immediately, without waiting on the revalidated server render.
  const current = link ?? create.result?.data ?? null;

  const edit = useOptimisticAction(adminEditTrackedLinkDestinationAction, {
    currentState: { destinationUrl: current?.destinationUrl ?? "" },
    updateFn: (_state, input) => ({ destinationUrl: input.destinationUrl }),
    onSuccess: () => toast.success("Short link destination updated"),
    onError: ({ error }) =>
      toast.error(
        error.serverError ??
          firstValidationMessage(error.validationErrors) ??
          "Failed to update the destination",
      ),
  });

  const setExpiry = useOptimisticAction(adminSetTrackedLinkExpiryAction, {
    currentState: { expiresAt: current?.expiresAt ?? null },
    updateFn: (_state, input) => ({ expiresAt: input.expiresAt }),
    onSuccess: ({ data }) =>
      toast.success(data?.expiresAt ? "Expiry set" : "Expiry cleared"),
    onError: ({ error }) =>
      toast.error(
        error.serverError ??
          firstValidationMessage(error.validationErrors) ??
          "Failed to update the expiry",
      ),
  });

  const destination = edit.optimisticState.destinationUrl;
  const expiresAt = setExpiry.optimisticState.expiresAt;

  if (!current) {
    const trimmed = draft.trim();
    return (
      <LabeledRow label="Short link">
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!trimmed) return;
            const message = validateDestination(trimmed);
            if (message) {
              setDraftError(message);
              return;
            }
            create.execute({ deliverableId, destinationUrl: trimmed });
          }}
        >
          <Input
            type="text"
            inputMode="url"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setDraftError(null);
            }}
            placeholder="Destination URL"
            aria-label={`Short link destination for ${creatorName}`}
            aria-invalid={draftError !== null}
            className="h-8 max-w-sm text-xs"
          />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-8 shrink-0"
            disabled={trimmed === "" || create.isPending}
            aria-label={`Mint short link for ${creatorName}`}
          >
            {create.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Link2 className="size-3.5" />
            )}
            Mint short link
          </Button>
        </form>
        {draftError ? (
          <FieldError className="mt-1.5 text-xs">{draftError}</FieldError>
        ) : (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Minted once. The destination can be changed later.
          </p>
        )}
      </LabeledRow>
    );
  }

  return (
    <LabeledRow
      label="Short link"
      end={
        <>
          <ExpiryControl
            creatorName={creatorName}
            expiresAt={expiresAt}
            onChange={(next) =>
              setExpiry.execute({ deliverableId, expiresAt: next })
            }
          />
          <InlineEditPopover
            title="Edit destination URL"
            ariaLabel={`Edit short link destination for ${creatorName}`}
            value={destination}
            validate={validateDestination}
            onSave={(destinationUrl) =>
              edit.execute({ deliverableId, destinationUrl })
            }
          />
        </>
      }
    >
      <div className="flex items-center gap-1">
        <span title={current.shortUrl} className="truncate font-mono text-sm">
          {current.shortUrl.replace(/^https?:\/\//, "")}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="-my-1 shrink-0 text-muted-foreground hover:text-foreground"
          aria-label={`Copy short link for ${creatorName}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(current.shortUrl);
              setCopied(true);
              toast.success("Short link copied to clipboard");
            } catch {
              toast.error("Failed to copy the short link");
            }
          }}
        >
          {copied ? (
            <Check className="size-3.5 text-success" />
          ) : (
            <Copy className="size-3.5" />
          )}
        </Button>
      </div>
      <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        {clicks.tracked && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="shrink-0">
                  {clicksCountLabel(clicks.clicks)}
                </span>
              </TooltipTrigger>
              <TooltipContent>{deliverableClicksLabel(clicks)}</TooltipContent>
            </Tooltip>
            <span aria-hidden className="shrink-0">
              ·
            </span>
          </>
        )}
        <span className="shrink-0">points to</span>
        <a
          href={destination}
          target="_blank"
          rel="noreferrer"
          className="truncate underline-offset-4 hover:text-foreground hover:underline"
        >
          {destination}
        </a>
      </div>
    </LabeledRow>
  );
}

function ExpiryControl({
  creatorName,
  expiresAt,
  onChange,
}: {
  creatorName: string;
  expiresAt: Date | null;
  onChange: (expiresAt: Date | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const expired = expiresAt !== null && expiresAt.getTime() < Date.now();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Edit short link expiry for ${creatorName}`}
          className={`text-xs underline-offset-4 hover:underline ${
            expired
              ? "text-destructive"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {expiresAt === null
            ? "Set expiry"
            : `${expired ? "Expired" : "Expires"} ${formatDate(expiresAt)}`}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <Calendar
          mode="single"
          selected={expiresAt ?? undefined}
          defaultMonth={expiresAt ?? undefined}
          onSelect={(date) => {
            if (!date) return;
            onChange(endOfDay(date));
            setOpen(false);
          }}
        />
        {expiresAt !== null && (
          <div className="border-t p-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              Clear expiry
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
