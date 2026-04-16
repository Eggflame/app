"use client";

import type { Table } from "@tanstack/react-table";
import { Ban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  ActionBar,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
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
import { adminBulkCancelInvitationsAction } from "@/features/organizations/actions";
import type { Invitation } from "./invitations-columns";

interface InvitationsActionBarProps {
  table: Table<Invitation>;
}

export function InvitationsActionBar({ table }: InvitationsActionBarProps) {
  const router = useRouter();
  const [cancelOpen, setCancelOpen] = useState(false);

  const rows = table.getFilteredSelectedRowModel().rows;

  const { executeAsync: bulkCancel, isPending } = useAction(
    adminBulkCancelInvitationsAction,
    {
      onSuccess: ({ data }) => {
        if (!data) return;
        if (data.canceled.length > 0) {
          toast.success(
            `Canceled ${data.canceled.length} invitation${data.canceled.length !== 1 ? "s" : ""}`,
          );
        }
        if (data.skipped.length > 0) {
          const reasons = data.skipped.map((s) => s.reason).join("\n");
          toast.warning(
            `Skipped ${data.skipped.length} invitation${data.skipped.length !== 1 ? "s" : ""}`,
            { description: reasons },
          );
        }
        table.toggleAllRowsSelected(false);
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to cancel invitations");
      },
    },
  );

  async function handleBulkCancel() {
    const invitationIds = rows.map((row) => row.original.id);
    await bulkCancel({ invitationIds });
    setCancelOpen(false);
  }

  return (
    <>
      <ActionBar
        open={rows.length > 0}
        onOpenChange={(open) => {
          if (!open) table.toggleAllRowsSelected(false);
        }}
      >
        <ActionBarSelection>{rows.length} selected</ActionBarSelection>
        <ActionBarSeparator />
        <ActionBarGroup>
          <ActionBarItem
            variant="destructive"
            onClick={() => setCancelOpen(true)}
            disabled={isPending}
          >
            <Ban className="mr-1.5 size-3.5" />
            Cancel invitations
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Cancel {rows.length} invitation{rows.length !== 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Only pending invitations will be canceled. Non-pending invitations
              in your selection will be skipped.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleBulkCancel}>
              Cancel Invitations
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
