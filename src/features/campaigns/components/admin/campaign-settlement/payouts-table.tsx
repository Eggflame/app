"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import {
  ActionBar,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
} from "@/components/ui/action-bar";
import { useTabPanelActive } from "@/components/ui/animated-tabs";
import { useDataTable } from "@/hooks/use-data-table";
import { formatCurrency } from "@/lib/format";
import type { ExtendedColumnSort } from "@/types/data-table";
import { createPayoutColumns, releaseGate } from "./payouts-columns";
import { useSettlementActions } from "./settlement-actions-provider";
import { warrantsBulkSelect } from "./settlement-table";
import type { SettlementRow } from "./types";

const QUERY_KEYS = {
  page: "payoutPage",
  perPage: "payoutPerPage",
  sort: "payoutSort",
};

export function PayoutsTable({
  rows,
  currency,
  releaseLock,
}: {
  rows: SettlementRow[];
  currency: string;
  releaseLock: string | null;
}) {
  const router = useRouter();
  const { confirmRelease, releasePending } = useSettlementActions();
  const panelActive = useTabPanelActive();

  const selectable = warrantsBulkSelect(rows, (row) =>
    releaseGate(row, releaseLock),
  );
  const columns = useMemo(
    () => createPayoutColumns({ currency, selectable, releaseLock }),
    [currency, selectable, releaseLock],
  );

  const { table } = useDataTable({
    data: rows,
    columns,
    initialState: {
      sorting: [
        { id: "payoutStatus", desc: false },
      ] as unknown as ExtendedColumnSort<SettlementRow>[],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.lineItemId,
    queryKeys: QUERY_KEYS,
  });

  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const sumLabel = formatCurrency(
    selected.reduce((acc, row) => acc + row.amountCents, 0),
    currency,
  );

  return (
    <>
      <DataTable
        table={table}
        isRowClickable={(row) => row.original.payout != null}
        onRowClick={(row) => {
          if (!row.original.payout) return;
          router.push(`/admin/payouts/${row.original.payout.id}`);
        }}
        emptyState={{ message: "No payouts on this campaign yet" }}
      />

      <ActionBar
        open={panelActive && selected.length > 0}
        onOpenChange={(open) => {
          if (!open) table.resetRowSelection();
        }}
      >
        <ActionBarSelection>{selected.length} selected</ActionBarSelection>
        <ActionBarGroup>
          <ActionBarItem
            onSelect={(event) => event.preventDefault()}
            disabled={releasePending}
            onClick={() =>
              confirmRelease({
                payoutIds: selected.flatMap((row) =>
                  row.payout ? [row.payout.id] : [],
                ),
                creatorNames: selected.map((row) => row.creatorName),
                sumLabel,
                onConfirmed: () => table.resetRowSelection(),
              })
            }
          >
            <Send />
            Release {sumLabel}
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>
    </>
  );
}
