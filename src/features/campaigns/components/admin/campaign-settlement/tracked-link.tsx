"use client";

import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  adminCreateTrackedLinkAction,
  adminEditTrackedLinkDestinationAction,
} from "@/features/deliverables/actions";
import type { TrackedLinkSummary } from "@/features/deliverables/tracked-link";
import { InlineEditPopover } from "./inline-edit-popover";
import { SectionLabel } from "./section-label";

/**
 * next-safe-action fires `onError` for validation failures too, with
 * `serverError` undefined, so a rejected destination would otherwise surface as
 * the generic fallback toast instead of the schema's own message.
 */
function firstValidationMessage(errors: unknown): string | null {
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
}: {
  deliverableId: string;
  creatorName: string;
  link: TrackedLinkSummary | null;
}) {
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);

  const create = useAction(adminCreateTrackedLinkAction, {
    onSuccess: () => {
      setDraft("");
      toast.success("Tracked link created");
    },
    onError: ({ error }) =>
      toast.error(
        error.serverError ??
          firstValidationMessage(error.validationErrors) ??
          "Failed to create the tracked link",
      ),
  });

  // The minted link is kept from the action result so the row flips over
  // immediately, without waiting on the revalidated server render.
  const current = link ?? create.result?.data ?? null;

  const edit = useOptimisticAction(adminEditTrackedLinkDestinationAction, {
    currentState: { destinationUrl: current?.destinationUrl ?? "" },
    updateFn: (_state, input) => ({ destinationUrl: input.destinationUrl }),
    onSuccess: () => toast.success("Tracked link destination updated"),
    onError: ({ error }) =>
      toast.error(
        error.serverError ??
          firstValidationMessage(error.validationErrors) ??
          "Failed to update the destination",
      ),
  });

  const destination = edit.optimisticState.destinationUrl;

  if (!current) {
    const trimmed = draft.trim();
    return (
      <Wrapper creatorName={creatorName}>
        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!trimmed) return;
            create.execute({ deliverableId, destinationUrl: trimmed });
          }}
        >
          <Input
            type="url"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="https://example.com/landing"
            aria-label={`Tracked link destination for ${creatorName}`}
            className="max-w-sm text-xs"
          />
          <Button
            type="submit"
            size="sm"
            disabled={trimmed === "" || create.isPending}
            aria-label={`Create tracked link for ${creatorName}`}
          >
            {create.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Link2 className="size-3.5" />
            )}
            Create link
          </Button>
        </form>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Entering a destination mints the link. It can be repointed later, but
          never re-minted.
        </p>
      </Wrapper>
    );
  }

  return (
    <Wrapper creatorName={creatorName}>
      <div className="mt-2 flex items-center gap-2">
        <Input
          readOnly
          value={current.shortUrl}
          aria-label={`Tracked link for ${creatorName}`}
          onFocus={(event) => event.currentTarget.select()}
          className="max-w-sm font-mono text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Copy tracked link for ${creatorName}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(current.shortUrl);
              setCopied(true);
              toast.success("Tracked link copied to clipboard");
            } catch {
              toast.error("Failed to copy the tracked link");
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
      <div className="mt-1.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        <span className="shrink-0">Points to</span>
        <a
          href={destination}
          target="_blank"
          rel="noreferrer"
          className="truncate underline-offset-4 hover:text-foreground hover:underline"
        >
          {destination}
        </a>
        <InlineEditPopover
          title="Edit destination URL"
          ariaLabel={`Edit tracked link destination for ${creatorName}`}
          value={destination}
          onSave={(destinationUrl) =>
            edit.execute({ deliverableId, destinationUrl })
          }
        />
      </div>
    </Wrapper>
  );
}

function Wrapper({
  creatorName,
  children,
}: {
  creatorName: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={`Tracked link section for ${creatorName}`}
      className="mt-6 border-t pt-4"
    >
      <SectionLabel>Tracked link</SectionLabel>
      {children}
    </section>
  );
}
