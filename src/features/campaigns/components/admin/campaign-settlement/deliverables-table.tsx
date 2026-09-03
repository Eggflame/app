"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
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
import { createDeliverableColumns, signOffRank } from "./deliverables-columns";
import { willAutoRelease } from "./derive-row-action";
import { deliverableStatusPhrase } from "./row-status";
import { useSettlementActions } from "./settlement-actions-provider";
import { statusOptions } from "./settlement-table";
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
}: {
  rows: SettlementRow[];
  campaignId: string;
  campaignStatus: CampaignStatus;
}) {
  const router = useRouter();
  const { confirmApprove, approvePending } = useSettlementActions();
  const panelActive = useTabPanelActive();

  const columns = useMemo(() => {
    const ranked = [...rows].sort((a, b) => signOffRank(a) - signOffRank(b));
    return createDeliverableColumns({
      campaignStatus,
      statusOptions: statusOptions(
        ranked.map((row) => deliverableStatusPhrase(row).label),
      ),
    });
  }, [rows, campaignStatus]);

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

  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const selectedIds = selected.flatMap((row) =>
    row.deliverable ? [row.deliverable.id] : [],
  );

  return (
    <>
      <DataTable
        table={table}
        onRowClick={(row) => {
          if (!row.original.deliverable) return;
          router.push(
            `/admin/campaigns/${campaignId}/deliverables/${row.original.deliverable.id}`,
          );
        }}
        emptyState={{ message: "No deliverables on this campaign yet" }}
      >
        <DataTableToolbar table={table} />
      </DataTable>

      <ActionBar
        open={panelActive && selected.length > 0}
        onOpenChange={(open) => {
          if (!open) table.resetRowSelection();
        }}
      >
        <ActionBarSelection>{selected.length} selected</ActionBarSelection>
        <ActionBarGroup>
          <ActionBarItem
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
