"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { useEntityModal } from "@/components/shared/entity-modal/entity-modal-provider";
import { Button } from "@/components/ui/button";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { useDataTable } from "@/hooks/use-data-table";
import { columns } from "./columns";

interface InvoiceTableProps {
  data: EnrichedInvoice[];
}

export function InvoiceTable({ data }: InvoiceTableProps) {
  const { openModal } = useEntityModal();
  const router = useRouter();

  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/invoices/${row.id}`)}
    >
      <DataTableToolbar table={table}>
        <Button size="sm" onClick={() => openModal("invoice")}>
          <Plus data-icon="inline-start" />
          <span className="hidden sm:inline">Create Invoice</span>
        </Button>
      </DataTableToolbar>
    </DataTable>
  );
}
