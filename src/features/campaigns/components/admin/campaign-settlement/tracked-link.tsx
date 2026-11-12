"use client";

import { Link2, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/shared/copy-button";
import { InlineEditPopover } from "@/components/shared/inline-edit-popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import {
  adminCreateTrackedLinkAction,
  adminDeleteTrackedLinkAction,
  adminEditTrackedLinkDestinationAction,
  adminResetTrackedLinkClicksAction,
} from "@/features/deliverables/actions";
import { ClicksCount } from "@/features/deliverables/components/clicks-count";
import { trackedLinkDestinationSchema } from "@/features/deliverables/schema";
import type { TrackedLinkSummary } from "@/features/deliverables/tracked-link";
import type { DeliverableClicks } from "@/features/deliverables/tracked-link-clicks";
import { LabeledRow } from "./labeled-row";
import { TrackedLinkDestinationDialog } from "./tracked-link-destination-dialog";
import { TrackedLinkResetDialog } from "./tracked-link-reset-dialog";

/**
 * next-safe-action fires `onError` for validation failures too, with
 * `serverError` undefined, so a rejected destination would otherwise surface as
 * the generic fallback toast instead of the schema's own message.
 */
export function validateDestination(value: string): string | null {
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
  readOnly,
}: {
  deliverableId: string;
  creatorName: string;
  link: TrackedLinkSummary | null;
  clicks: DeliverableClicks;
  readOnly: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingDestination, setPendingDestination] = useState<string | null>(
    null,
  );
  const [lastCandidate, setLastCandidate] = useState("");
  const [resetOpen, setResetOpen] = useState(false);

  const create = useAction(adminCreateTrackedLinkAction, {
    onSuccess: () => {
      setDraft("");
      setDeleted(false);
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
  const current = deleted ? null : (link ?? create.result?.data ?? null);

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

  const remove = useAction(adminDeleteTrackedLinkAction, {
    onSuccess: () => {
      setDeleted(true);
      setDeleteOpen(false);
      toast.success("Short link deleted");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete the short link"),
  });

  const reset = useOptimisticAction(adminResetTrackedLinkClicksAction, {
    currentState: clicks,
    updateFn: (): DeliverableClicks => ({
      tracked: true,
      clicks: 0,
      excluded: 0,
    }),
    onSuccess: () => {
      setResetOpen(false);
      toast.success("Clicks reset");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to reset the clicks"),
  });

  const destination = edit.optimisticState.destinationUrl;
  const shownClicks = reset.optimisticState;

  if (!current && readOnly) {
    return (
      <LabeledRow label="Short link">
        <p className="pt-0.5 text-sm text-muted-foreground">No short link</p>
      </LabeledRow>
    );
  }

  if (!current) {
    const trimmed = draft.trim();
    return (
      <LabeledRow label="Short link">
        <form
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
          <InputGroup className="h-11 rounded-lg">
            <InputGroupInput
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
              className="h-full"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              className="mr-1.5 h-8"
              disabled={trimmed === "" || create.isPending}
              aria-label={`Mint short link for ${creatorName}`}
            >
              {create.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Link2 className="size-3.5" />
              )}
              Mint
            </Button>
          </InputGroup>
        </form>
        {draftError && (
          <FieldError className="mt-1.5 text-xs">{draftError}</FieldError>
        )}
      </LabeledRow>
    );
  }

  return (
    <LabeledRow
      label="Short link"
      end={
        !readOnly && (
          <>
            <InlineEditPopover
              title="Edit destination URL"
              ariaLabel={`Edit short link destination for ${creatorName}`}
              value={destination}
              validate={validateDestination}
              onSave={(destinationUrl) => {
                setPendingDestination(destinationUrl);
                setLastCandidate(destinationUrl);
              }}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground hover:text-destructive"
              aria-label={`Delete short link for ${creatorName}`}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </>
        )
      }
    >
      <div className="flex items-center gap-1">
        <span title={current.shortUrl} className="truncate font-mono text-sm">
          {current.shortUrl.replace(/^https?:\/\//, "")}
        </span>
        <CopyButton
          text={current.shortUrl}
          label={`Copy short link for ${creatorName}`}
          className="-my-1"
        />
      </div>
      {shownClicks.tracked && (
        <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <ClicksCount clicks={shownClicks} className="shrink-0" />
          {!readOnly && shownClicks.clicks + shownClicks.excluded > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="-my-2 shrink-0 text-muted-foreground hover:text-foreground"
              aria-label={`Reset clicks for ${creatorName}`}
              onClick={() => setResetOpen(true)}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          )}
        </div>
      )}
      <p className="mt-0.5 truncate text-xs text-muted-foreground">
        points to{" "}
        <a
          href={destination}
          title={destination}
          target="_blank"
          rel="noreferrer"
          className="underline-offset-4 hover:text-foreground hover:underline"
        >
          {destination}
        </a>
      </p>
      <TrackedLinkDestinationDialog
        open={pendingDestination !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDestination(null);
        }}
        onConfirm={() => {
          if (pendingDestination === null) return;
          edit.execute({ deliverableId, destinationUrl: pendingDestination });
          setPendingDestination(null);
        }}
        currentUrl={destination}
        nextUrl={pendingDestination ?? lastCandidate}
      />
      <TrackedLinkResetDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        onConfirm={() => reset.execute({ deliverableId })}
        pending={reset.isPending}
      />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this short link?</AlertDialogTitle>
            <AlertDialogDescription>
              The short link stops working right away and all click tracking for
              it is deleted. This cannot be undone. You can mint a new link with
              a new address afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              Keep link
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                remove.execute({ deliverableId });
              }}
            >
              {remove.isPending && <Loader2 className="size-4 animate-spin" />}
              Delete link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </LabeledRow>
  );
}
