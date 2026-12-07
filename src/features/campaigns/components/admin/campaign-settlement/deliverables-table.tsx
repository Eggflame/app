"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import {
  ActionBar,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
} from "@/components/ui/action-bar";
import { useTabPanelActive } from "@/components/ui/animated-tabs";
import type { CampaignStatus } from "@/features/campaigns/status";
import { useDataTable } from "@/hooks/use-data-table";
import type { ExtendedColumnSort } from "@/types/data-table";
import {
  approvalGate,
  createDeliverableColumns,
  createHeldSignOffRank,
} from "./deliverables-columns";
import { willAutoRelease } from "./derive-row-action";
import { useSettlementActions } from "./settlement-actions-provider";
import { warrantsBulkSelect } from "./settlement-table";
import type { SettlementRow } from "./types";

const QUERY_KEYS = {
  page: "deliverablePage",
  perPage: "deliverablePerPage",
  sort: "deliverableSort",
};

export function DeliverablesTable({
  rows,
  campaignId,
  campaignStatus,
  currency,
  locked,
}: {
  rows: SettlementRow[];
  campaignId: string;
  campaignStatus: CampaignStatus;
  currency: string;
  locked: boolean;
}) {
  const router = useRouter();
  const { confirmApprove, approvePending } = useSettlementActions();
  const panelActive = useTabPanelActive();
  const [heldRank] = useState(createHeldSignOffRank);

  const selectable =
    !locked &&
    warrantsBulkSelect(rows, (row) => approvalGate(row, campaignStatus));
  const columns = useMemo(
    () =>
      createDeliverableColumns({
        campaignStatus,
        currency,
        selectable,
        locked,
        rankOf: heldRank.rank,
      }),
    [campaignStatus, currency, selectable, locked, heldRank],
  );

  const { table } = useDataTable({
    data: rows,
    columns,
    initialState: {
      sorting: [
        { id: "deliverableStatus", desc: false },
      ] as unknown as ExtendedColumnSort<SettlementRow>[],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.lineItemId,
    queryKeys: QUERY_KEYS,
  });

  heldRank.sync(table.state.sorting);

  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const selectedIds = selected.flatMap((row) =>
    row.deliverable ? [row.deliverable.id] : [],
  );

  return (
    <>
      <DataTable
        table={table}
        isRowClickable={(row) => row.original.deliverable != null}
        onRowClick={(row) => {
          if (!row.original.deliverable) return;
          router.push(
            `/admin/campaigns/${campaignId}/deliverables/${row.original.deliverable.id}`,
          );
        }}
        emptyState={{ message: "No deliverables on this campaign yet" }}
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
            disabled={approvePending}
            onClick={() =>
              confirmApprove({
                deliverableIds: selectedIds,
                autoRelease: selected.some(willAutoRelease),
                onConfirmed: () => table.resetRowSelection(),
              })
            }
          >
            <Check />
            Approve {selected.length}
          </ActionBarItem>
        </ActionBarGroup>
      </ActionBar>
    </>
  );
}
