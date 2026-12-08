"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { NotificationsIcon, SpinnerIcon } from "@/components/icons";
import {
  ActionBar,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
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
  adminBulkDeleteNotificationsAction,
  adminBulkMarkNotificationsReadAction,
  adminMarkNotificationReadAction,
} from "@/features/notifications/actions";
import type { AdminNotificationItem } from "@/features/notifications/db";
import { notificationHref } from "@/features/notifications/routing";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import { whenSucceeded } from "@/lib/when-succeeded";
import { columns } from "./columns";

interface Props {
  data: AdminNotificationItem[];
}

export function NotificationsDataTable({ data }: Props) {
  const router = useRouter();
  const { table } = usePersistedDataTable({
    data,
    columns,
    storageKey: "admin-table:notifications",
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 20, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  const selectedRows = table.getSelectedRowModel().rows;
  const selectionCount = selectedRows.length;
  const selectedIds = selectedRows.map((r) => r.original.id);

  const [deleteOpen, setDeleteOpen] = useState(false);

  const markOne = useAction(adminMarkNotificationReadAction);
  const markRead = useAction(adminBulkMarkNotificationsReadAction, {
    onSuccess: ({ data: result }) => {
      if (!result) return;
      table.resetRowSelection();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to mark as read"),
  });

  const del = useAction(adminBulkDeleteNotificationsAction, {
    onSuccess: ({ data: result }) => {
      if (!result) return;
      table.resetRowSelection();
      setDeleteOpen(false);
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to delete");
      setDeleteOpen(false);
    },
  });

  const handleRowClick = async (row: { original: AdminNotificationItem }) => {
    const n = row.original;
    const href = notificationHref(n);
    if (!n.readAt) {
      await markOne.executeAsync({ id: n.id });
    }
    if (href) router.push(href);
  };

  return (
    <>
      <DataTable
        table={table}
        onRowClick={handleRowClick}
        emptyState={{
          icon: NotificationsIcon,
          message: "No notifications yet",
          description: "Payout failures and paid invoices will show up here.",
        }}
      >
        <DataTableToolbar table={table} />
      </DataTable>

      <ActionBar
        open={selectionCount > 0}
        onEscapeKeyDown={() => table.resetRowSelection()}
      >
        <ActionBarSelection>{selectionCount} selected</ActionBarSelection>
        <ActionBarGroup>
          <ActionBarItem
            disabled={markRead.isExecuting}
            onClick={() =>
              whenSucceeded(
                markRead.executeAsync({ ids: selectedIds }),
                (result) => {
                  if (result) toast.success(`Marked ${result.count} as read.`);
                },
              )
            }
          >
            Mark as read
          </ActionBarItem>
          <ActionBarItem
            disabled={del.isExecuting}
            onClick={() => setDeleteOpen(true)}
          >
            Delete
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selectionCount} notification
              {selectionCount === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. The underlying events (failed transfers,
              paid invoices) are not affected. Only the notification rows are
              removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={del.isExecuting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={del.isExecuting}
              onClick={() =>
                whenSucceeded(
                  del.executeAsync({ ids: selectedIds }),
                  (result) => {
                    if (result)
                      toast.success(
                        `Deleted ${result.count} notification${result.count === 1 ? "" : "s"}.`,
                      );
                  },
                )
              }
            >
              {del.isExecuting && (
                <SpinnerIcon className="size-3.5 animate-spin" />
              )}
              Delete {selectionCount}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
