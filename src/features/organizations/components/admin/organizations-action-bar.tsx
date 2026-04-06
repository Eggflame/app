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
import { resendInvitationAction } from "@/features/auth/actions";
import { adminDeleteOrganizationAction } from "@/features/organizations/actions";
import type { Organization } from "./columns";

interface OrganizationsActionBarProps {
  table: Table<Organization>;
}

export function OrganizationsActionBar({ table }: OrganizationsActionBarProps) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const rows = table.getFilteredSelectedRowModel().rows;

  const { execute: deleteOrg, isPending: isDeleting } = useAction(
    adminDeleteOrganizationAction,
    {
      onSuccess: () => {
        toast.success("Organization deleted");
      },
      onError: () => {
        toast.error("Failed to delete organization");
      },
    },
  );

  const { execute: resendInvite, isPending: isResending } = useAction(
    resendInvitationAction,
    {
      onSuccess: () => {
        toast.success("Invitation resent");
      },
      onError: () => {
        toast.error("Failed to resend invitation");
      },
    },
  );

  const isPending = isDeleting || isResending;

  function handleBulkDelete() {
    for (const row of rows) {
      deleteOrg({ id: row.original.id });
    }
    table.toggleAllRowsSelected(false);
    router.refresh();
  }

  function handleBulkResendInvite() {
    const rowsWithEmail = rows.filter((row) => row.original.ownerEmail);
    if (rowsWithEmail.length === 0) {
      toast.error("No selected organizations have an owner email");
      return;
    }
    for (const row of rowsWithEmail) {
      resendInvite({ email: row.original.ownerEmail as string });
    }
    table.toggleAllRowsSelected(false);
  }

  return (
    <>
      <ActionBar
        open={rows.length > 0}
        onOpenChange={(open) => {
          if (!open) table.toggleAllRowsSelected(false);
        }}
      >
        <ActionBarSelection>
          {rows.length} selected
        </ActionBarSelection>
        <ActionBarSeparator />
        <ActionBarGroup>
          <ActionBarItem
            onClick={handleBulkResendInvite}
            disabled={isPending}
          >
            <Mail className="mr-1.5 size-3.5" />
            Resend invite
          </ActionBarItem>
          <ActionBarItem
            variant="destructive"
            onClick={() => setDeleteOpen(true)}
            disabled={isPending}
          >
            <Trash2 className="mr-1.5 size-3.5" />
            Delete
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {rows.length} organization{rows.length !== 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the selected organizations and all
              associated data including campaigns, members, invitations, and
              channels. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleBulkDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
