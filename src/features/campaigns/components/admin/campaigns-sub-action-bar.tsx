"use client";

import type { Table } from "@tanstack/react-table";
import { Trash2 } from "lucide-react";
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
import { adminBulkDeleteCampaignsAction } from "@/features/campaigns/actions";
import type { CampaignRow } from "./campaigns-sub-columns";

interface CampaignsSubActionBarProps {
  table: Table<CampaignRow>;
}

export function CampaignsSubActionBar({ table }: CampaignsSubActionBarProps) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const rows = table.getFilteredSelectedRowModel().rows;
  const draftRows = rows.filter((r) => r.original.status === "draft");
  const nonDraftCount = rows.length - draftRows.length;

  const { execute, isPending } = useAction(adminBulkDeleteCampaignsAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.deleted.length > 0) {
        toast.success(
          `Deleted ${data.deleted.length} campaign${data.deleted.length !== 1 ? "s" : ""}`,
        );
      }
      if (data.skipped.length > 0) {
        toast.warning(
          `Skipped ${data.skipped.length} non-draft campaign${data.skipped.length !== 1 ? "s" : ""}`,
        );
      }
      table.toggleAllRowsSelected(false);
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to delete campaigns");
    },
  });

  function handleBulkDelete() {
    const ids = rows.map((r) => r.original.id);
    execute({ ids });
    setDeleteOpen(false);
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
            onClick={() => setDeleteOpen(true)}
            disabled={isPending || draftRows.length === 0}
          >
            <Trash2 className="mr-1.5 size-3.5" />
            Delete {draftRows.length} draft{draftRows.length !== 1 ? "s" : ""}
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {draftRows.length} campaign
              {draftRows.length !== 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the selected draft campaigns. This
              action cannot be undone.
              {nonDraftCount > 0 && (
                <>
                  {" "}
                  {nonDraftCount} non-draft campaign
                  {nonDraftCount !== 1 ? "s" : ""} will be skipped.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleBulkDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
