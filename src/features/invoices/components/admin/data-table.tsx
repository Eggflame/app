"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { InvoicesIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { hasAmbiguousCurrencySymbols } from "@/components/shared/money-cell";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import { columns } from "./columns";

interface InvoiceTableProps {
  data: EnrichedInvoice[];
}

export function InvoiceTable({ data }: InvoiceTableProps) {
  const router = useRouter();
  const showCurrencyCode = useMemo(
    () => hasAmbiguousCurrencySymbols(data.map((row) => row.currency)),
    [data],
  );
  const { table } = usePersistedDataTable({
    data,
    columns,
    storageKey: "admin-table:invoices",
    initialState: {
      sorting: [
        { id: "status", desc: false },
        { id: "createdAt", desc: true },
      ],
      columnVisibility: { createdAt: false },
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
    meta: { showCurrencyCode },
  });

  if (data.length === 0) {
    return (
      <EmptyState
        icon={InvoicesIcon}
        message="No invoices yet"
        description={
          <>
            Invoices are created when a campaign is activated.{" "}
            <Link href="/admin/campaigns/new">Create a campaign</Link>.
          </>
        }
      />
    );
  }

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/invoices/${row.original.id}`)}
    >
      <DataTableToolbar table={table} searchPlaceholder="Search invoices..." />
    </DataTable>
  );
}
