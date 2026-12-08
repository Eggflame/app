"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { PayoutsIcon, SpinnerIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { hasAmbiguousCurrencySymbols } from "@/components/shared/money-cell";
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
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import { whenSucceeded } from "@/lib/when-succeeded";
import type { ExtendedColumnSort } from "@/types/data-table";
import { type AdminPayoutRow, columns } from "./columns";

interface PayoutsDataTableProps {
  data: AdminPayoutRow[];
}

export function PayoutsDataTable({ data }: PayoutsDataTableProps) {
  const router = useRouter();
  const showCurrencyCode = useMemo(
    () => hasAmbiguousCurrencySymbols(data.map((row) => row.currency)),
    [data],
  );
  const { table } = usePersistedDataTable({
    data,
    columns,
    storageKey: "admin-table:payouts",
    initialState: {
      sorting: [
        { id: "payoutStatus", desc: false },
        { id: "releasedAt", desc: true },
      ] as unknown as ExtendedColumnSort<AdminPayoutRow>[],
      columnVisibility: { releasedAt: false },
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
    meta: { showCurrencyCode },
  });

  const selectedRows = table.getSelectedRowModel().rows;
  const selectionCount = selectedRows.length;

  const [confirmOpen, setConfirmOpen] = useState(false);

  function reportRelease(result?: {
    attempted: number;
    succeeded: number;
    failed: { payoutId: string; creatorName: string; reason: string }[];
  }) {
    if (!result) return;
    if (result.failed.length === 0) {
      toast.success(`Released ${result.succeeded} of ${result.attempted}.`);
    } else {
      toast.warning(
        `Released ${result.succeeded} of ${result.attempted}. ${result.failed.length} failed.`,
        {
          description: (
            <ul className="mt-2 space-y-1 text-xs">
              {result.failed.map((f) => (
                <li key={f.payoutId}>
                  <span className="font-medium">{f.creatorName}:</span>{" "}
                  {f.reason}
                </li>
              ))}
            </ul>
          ),
          duration: 15000,
        },
      );
    }
  }

  const { executeAsync, isExecuting } = useAction(
    adminBulkReleasePayoutsAction,
    {
      onSuccess: ({ data: result }) => {
        if (!result) return;
        table.resetRowSelection();
        setConfirmOpen(false);
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Bulk release failed");
      },
    },
  );

  if (data.length === 0) {
    return (
      <EmptyState
        icon={PayoutsIcon}
        message="No payouts yet"
        description={
          <>
            Payouts are created when a campaign is activated.{" "}
            <Link href="/admin/campaigns/new">Create a campaign</Link>.
          </>
        }
      />
    );
  }

  return (
    <>
      <DataTable
        table={table}
        onRowClick={(row) => router.push(`/admin/payouts/${row.original.id}`)}
      >
        <DataTableToolbar table={table} searchPlaceholder="Search payouts..." />
      </DataTable>

      <ActionBar
        open={selectionCount > 0}
        onEscapeKeyDown={() => table.resetRowSelection()}
      >
        <ActionBarSelection>{selectionCount} selected</ActionBarSelection>
        <ActionBarGroup>
          <ActionBarItem
            disabled={isExecuting}
            onClick={() => setConfirmOpen(true)}
          >
            Release {selectionCount}{" "}
            {selectionCount === 1 ? "payout" : "payouts"}
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Release {selectionCount}{" "}
              {selectionCount === 1 ? "payout" : "payouts"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Each selected payout will transfer its creator amount via Stripe.
              Per-payout outcomes are aggregated. A single failure won't abort
              the rest.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isExecuting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isExecuting}
              onClick={() =>
                whenSucceeded(
                  executeAsync({
                    payoutIds: selectedRows.map((r) => r.original.id),
                  }),
                  reportRelease,
                )
              }
            >
              {isExecuting && <SpinnerIcon className="size-3.5 animate-spin" />}
              Release {selectionCount}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
