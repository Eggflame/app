"use client";

import * as React from "react";
import { SpinnerIcon } from "@/components/icons";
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
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";

interface FormShellProps {
  /**
   * Status text shown at the left of the sticky footer. Defaults to a
   * dirty/clean message derived from `isDirty`.
   */
  statusMessage?: string;
  /**
   * Whether the form has unsaved changes. When dirty, Discard confirms via the
   * dialog first; when clean, it runs `onDiscard` immediately (no confirmation).
   */
  isDirty: boolean;
  discardTitle?: string;
  discardDescription?: string;
  /** Runs once discard is confirmed (or immediately when the form is clean). */
  onDiscard: () => void;
  /**
   * Edit forms disable Discard when there is nothing to revert / while saving.
   * Create forms leave it enabled so a clean form can navigate away at once.
   */
  discardDisabled?: boolean;
  submitLabel?: string;
  submitDisabled: boolean;
  submitPending: boolean;
  /** Set when the footer renders outside the <form>; targets it by id. */
  submitFormId?: string;
  /**
   * When set, the footer stays mounted and slides open or closed instead of
   * mounting abruptly. Leave unset for footers that are always shown.
   */
  visible?: boolean;
  /** Content rendered left of the action buttons (e.g. an "Activate on save" switch). */
  children?: React.ReactNode;
}

export function FormShell({
  statusMessage,
  isDirty,
  discardTitle = "Discard changes?",
  discardDescription = "Your changes haven't been saved. This will revert the form to the last saved state.",
  onDiscard,
  discardDisabled,
  submitLabel = "Save changes",
  submitDisabled,
  submitPending,
  submitFormId,
  visible,
  children,
}: FormShellProps) {
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const resolvedStatus =
    statusMessage ??
    (isDirty ? "You have unsaved changes" : "No unsaved changes");

  function handleDiscardClick() {
    if (isDirty) {
      setDiscardOpen(true);
    } else {
      onDiscard();
    }
  }

  function confirmDiscard() {
    setDiscardOpen(false);
    onDiscard();
  }

  return (
    <>
      <StickyFooter variant="save" visible={visible}>
        <StickyFooterStatus
          message={resolvedStatus}
          blocking={Boolean(statusMessage) && submitDisabled && !submitPending}
        />
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {children}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={handleDiscardClick}
              disabled={discardDisabled}
            >
              Discard
            </Button>
            <Button type="submit" form={submitFormId} disabled={submitDisabled}>
              {submitPending ? (
                <SpinnerIcon className="mr-1.5 size-4 animate-spin" />
              ) : null}
              {submitLabel}
            </Button>
          </div>
        </div>
      </StickyFooter>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{discardTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {discardDescription}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDiscard}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
