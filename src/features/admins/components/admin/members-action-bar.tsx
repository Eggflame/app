"use client";

import type { Table } from "@tanstack/react-table";
import { Mail, Trash2 } from "lucide-react";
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
import {
  adminBulkRemoveMembersAction,
  adminBulkResendInvitationsAction,
} from "@/features/organizations/actions";
import type { Member } from "./members-columns";

interface MembersActionBarProps {
  table: Table<Member>;
  organizationId: string;
}

export function MembersActionBar({
  table,
  organizationId,
}: MembersActionBarProps) {
  const router = useRouter();
  const [resendOpen, setResendOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);

  const rows = table.getFilteredSelectedRowModel().rows;

  const { execute: bulkResend, isPending: isResending } = useAction(
    adminBulkResendInvitationsAction,
    {
      onSuccess: ({ data }) => {
        if (!data) return;
        if (data.sent.length > 0) {
          toast.success(
            `Resent ${data.sent.length} invitation${data.sent.length !== 1 ? "s" : ""}`,
          );
        }
        if (data.failed.length > 0) {
          toast.warning(
            `Failed to resend ${data.failed.length} invitation${data.failed.length !== 1 ? "s" : ""}`,
          );
        }
        table.toggleAllRowsSelected(false);
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to resend invitations");
      },
    },
  );

  const { execute: bulkRemove, isPending: isRemoving } = useAction(
    adminBulkRemoveMembersAction,
    {
      onSuccess: ({ data }) => {
        if (!data) return;
        if (data.removed.length > 0) {
          toast.success(
            `Removed ${data.removed.length} member${data.removed.length !== 1 ? "s" : ""}`,
          );
        }
        if (data.skipped.length > 0) {
          toast.warning(
            `Skipped ${data.skipped.length} member${data.skipped.length !== 1 ? "s" : ""}`,
          );
        }
        table.toggleAllRowsSelected(false);
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to remove members");
      },
    },
  );

  const isPending = isResending || isRemoving;

  function handleBulkResend() {
    const emails = rows.map((r) => r.original.user.email);
    bulkResend({ emails });
    setResendOpen(false);
  }

  function handleBulkRemove() {
    const memberIds = rows.map((r) => r.original.id);
    bulkRemove({ organizationId, memberIds });
    setRemoveOpen(false);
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
            onClick={() => setResendOpen(true)}
            disabled={isPending}
          >
            <Mail className="mr-1.5 size-3.5" />
            Resend invitation{rows.length !== 1 ? "s" : ""}
          </ActionBarItem>
          <ActionBarItem
            variant="destructive"
            onClick={() => setRemoveOpen(true)}
            disabled={isPending}
          >
            <Trash2 className="mr-1.5 size-3.5" />
            Remove member{rows.length !== 1 ? "s" : ""}
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>

      <AlertDialog open={resendOpen} onOpenChange={setResendOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Resend {rows.length} invitation{rows.length !== 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              A new sign-in link will be sent to each selected member.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkResend}>
              Send
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {rows.length} member{rows.length !== 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The selected members will be removed from this organization. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleBulkRemove}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
