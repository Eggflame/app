"use client";

import type { Table } from "@tanstack/react-table";
import { Banknote } from "lucide-react";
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
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import type { PayoutRow } from "./columns";

interface PayoutsActionBarProps {
  table: Table<PayoutRow>;
}

export function PayoutsActionBar({ table }: PayoutsActionBarProps) {
  const router = useRouter();
  const [releaseOpen, setReleaseOpen] = useState(false);

  const rows = table.getFilteredSelectedRowModel().rows;

  const releasableRows = rows.filter(
    (row) =>
      row.original.status === "paid" && !row.original.payout?.stripeTransferId,
  );

  const { execute, isPending } = useAction(adminBulkReleasePayoutsAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.succeeded.length > 0) {
        toast.success(
          `Released ${data.succeeded.length} payout${data.succeeded.length !== 1 ? "s" : ""}`,
        );
      }
      if (data.failed.length > 0) {
        toast.error(
          `Failed to release ${data.failed.length} payout${data.failed.length !== 1 ? "s" : ""}`,
        );
      }
      table.toggleAllRowsSelected(false);
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to release payouts");
    },
  });

  function handleBulkRelease() {
    const invoiceIds = releasableRows.map((row) => row.original.id);
    if (invoiceIds.length === 0) {
      toast.error("No selected invoices are eligible for payout release");
      return;
    }
    execute({ invoiceIds });
    setReleaseOpen(false);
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
            onClick={() => setReleaseOpen(true)}
            disabled={isPending || releasableRows.length === 0}
          >
            <Banknote className="mr-1.5 size-3.5" />
            Release {releasableRows.length} payout
            {releasableRows.length !== 1 ? "s" : ""}
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>

      <AlertDialog open={releaseOpen} onOpenChange={setReleaseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Release {releasableRows.length} payout
              {releasableRows.length !== 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will create Stripe transfers to the creators for the selected
              paid invoices. Platform fees will be deducted automatically. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkRelease} disabled={isPending}>
              Release payouts
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
