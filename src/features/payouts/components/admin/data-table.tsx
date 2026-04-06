"use client";

import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { useDataTable } from "@/hooks/use-data-table";
import { columns } from "./columns";
import { PayoutsActionBar } from "./payouts-action-bar";

interface PayoutsDataTableProps {
  data: EnrichedInvoice[];
}

export function PayoutsDataTable({ data }: PayoutsDataTableProps) {
  const router = useRouter();
  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [{ id: "paidAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      actionBar={<PayoutsActionBar table={table} />}
      onRowClick={(row) => router.push(`/admin/invoices/${row.original.id}`)}
    >
      <DataTableToolbar table={table} />
    </DataTable>
  );
}
