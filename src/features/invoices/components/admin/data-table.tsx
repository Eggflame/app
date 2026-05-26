"use client";

import { DataTable } from "@/components/data-table/data-table";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { useDataTable } from "@/hooks/use-data-table";
import { columns } from "./columns";

interface InvoiceTableProps {
  data: EnrichedInvoice[];
}

export function InvoiceTable({ data }: InvoiceTableProps) {
  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [
        { id: "status", desc: false },
        { id: "createdAt", desc: true },
      ],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return <DataTable table={table} />;
}
