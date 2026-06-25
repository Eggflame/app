"use client";

import { CheckCircle2, CircleDot, Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { DeliverableStatus } from "@/features/deliverables/status";

interface DeliverableBlockProps {
  deliverableId: string;
  status: string;
  brief: string;
  creatorName: string;
  /** Payout amount in campaign currency, pre-formatted for the confirm copy. */
  amountFormatted: string;
  payoutMode: "auto" | "manual";
  invoicePaid: boolean;
  /** True once the line item's payout transfer has fired (freezes sign-off). */
  released: boolean;
  /** Sign-off, un-approval and brief edits are only legal while the campaign is active. */
  campaignActive: boolean;
}

export function DeliverableBlock({
  deliverableId,
  status,
  brief,
  creatorName,
  amountFormatted,
  payoutMode,
  invoicePaid,
  released,
  campaignActive,
}: DeliverableBlockProps) {
  const approved = status === DeliverableStatus.approved;

  return (
    <div className="rounded-md border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Deliverable
        </span>
        {approved ? (
          <Badge variant="success">
            <CheckCircle2 /> Approved
          </Badge>
        ) : (
          <Badge variant="warning">
            <CircleDot /> Pending
          </Badge>
        )}
      </div>

      <div className="mt-2 flex items-start justify-between gap-2">
        <p className="whitespace-pre-wrap text-sm">{brief || "—"}</p>
        {!approved && campaignActive ? (
          <EditBriefButton deliverableId={deliverableId} brief={brief} />
        ) : null}
      </div>

      {campaignActive ? (
        <DeliverableControls
          deliverableId={deliverableId}
          approved={approved}
          released={released}
          creatorName={creatorName}
          amountFormatted={amountFormatted}
          willReleaseNow={payoutMode === "auto" && invoicePaid}
        />
      ) : null}
    </div>
  );
}

function DeliverableControls({
  deliverableId,
  approved,
  released,
  creatorName,
  amountFormatted,
  willReleaseNow,
}: {
  deliverableId: string;
  approved: boolean;
  released: boolean;
  creatorName: string;
  amountFormatted: string;
  willReleaseNow: boolean;
}) {
  if (!approved) {
    return (
      <div className="mt-3 flex items-center gap-3">
        <ApproveButton
          deliverableId={deliverableId}
          creatorName={creatorName}
          amountFormatted={amountFormatted}
          willReleaseNow={willReleaseNow}
        />
      </div>
    );
  }

  if (released) {
    return (
      <p className="mt-3 text-xs text-muted-foreground">
        Brief locked — payout released
      </p>
    );
  }

  return (
    <div className="mt-3 flex items-center gap-3">
      <UnapproveButton
        deliverableId={deliverableId}
        creatorName={creatorName}
      />
    </div>
  );
}

function ApproveButton({
  deliverableId,
  creatorName,
  amountFormatted,
  willReleaseNow,
}: {
  deliverableId: string;
  creatorName: string;
  amountFormatted: string;
  willReleaseNow: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const { execute, isPending } = useAction(adminApproveDeliverableAction, {
    onSuccess: () => {
      toast.success(
        willReleaseNow
          ? `Approved — released ${amountFormatted} to ${creatorName}`
          : `Approved ${creatorName}'s deliverable`,
      );
      setOpen(false);
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to approve deliverable");
    },
  });

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button size="sm">Approve</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {willReleaseNow
              ? `Release ${creatorName}'s payout now?`
              : `Sign off ${creatorName}'s deliverable?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {willReleaseNow
              ? `The invoice is paid and ${creatorName} is on auto-payout, so approving transfers ${amountFormatted} immediately. This can't be undone once the transfer fires.`
              : "You can undo this until the payout transfer fires."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => execute({ deliverableId })}
            disabled={isPending}
          >
            {isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {willReleaseNow ? "Approve & release" : "Approve"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function UnapproveButton({
  deliverableId,
  creatorName,
}: {
  deliverableId: string;
  creatorName: string;
}) {
  const router = useRouter();

  const { execute, isPending } = useAction(adminUnapproveDeliverableAction, {
    onSuccess: () => {
      toast.success(`Reverted ${creatorName}'s deliverable to pending`);
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to un-approve deliverable");
    },
  });

  return (
    <button
      type="button"
      onClick={() => execute({ deliverableId })}
      disabled={isPending}
      className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-60"
    >
      Undo approval
    </button>
  );
}

function EditBriefButton({
  deliverableId,
  brief,
}: {
  deliverableId: string;
  brief: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(brief);

  const { execute, isPending } = useAction(adminEditDeliverableBriefAction, {
    onSuccess: () => {
      toast.success("Brief updated");
      setOpen(false);
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update brief");
    },
  });

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setValue(brief);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="xs">
          <Pencil /> Edit
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Edit brief</p>
        <Textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          rows={3}
        />
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => execute({ deliverableId, description: value })}
            disabled={isPending}
          >
            {isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
