"use client";

import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { useDataTable } from "@/hooks/use-data-table";
import { type AdminPayoutRow, columns } from "./columns";

interface PayoutsDataTableProps {
  data: AdminPayoutRow[];
}

export function PayoutsDataTable({ data }: PayoutsDataTableProps) {
  const router = useRouter();
  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) =>
        router.push(
          `/admin/campaigns/${row.original.campaign.id}?tab=payouts#payout-${row.original.id}`,
        )
      }
    >
      <DataTableToolbar table={table} />
    </DataTable>
  );
}
