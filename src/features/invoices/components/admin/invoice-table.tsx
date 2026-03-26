"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import { useEntityModal } from "@/components/shared/entity-modal/entity-modal-provider";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { columns } from "./columns";

interface InvoiceTableProps {
  data: EnrichedInvoice[];
}

export function InvoiceTable({ data }: InvoiceTableProps) {
  const { openModal } = useEntityModal();
  const router = useRouter();

  return (
    <DataTable.Root data={data} columns={columns}>
      <DataTable.Toolbar>
        <div className="flex items-center justify-end">
          <Button size="sm" onClick={() => openModal("invoice")}>
            <Plus data-icon="inline-start" />
            <span className="hidden sm:inline">Create Invoice</span>
          </Button>
        </div>
      </DataTable.Toolbar>

      <DataTable.Content<EnrichedInvoice>
        onRowClick={(row) => router.push(`/admin/invoices/${row.id}`)}
        emptyMessage="No invoices found."
      />
      <DataTable.Pagination pageSizes={[10, 20, 30, 50]} />
    </DataTable.Root>
  );
}
