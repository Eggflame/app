"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { columns } from "./columns";

interface InvoiceTableProps {
  data: EnrichedInvoice[];
}

export function InvoiceTable({ data }: InvoiceTableProps) {
  const router = useRouter();

  return (
    <DataTable.Root data={data} columns={columns}>
      <DataTable.Toolbar>
        <div className="flex items-center justify-end">
          <Button size="sm" asChild>
            <Link href="/admin/invoices/new">
              <Plus data-icon="inline-start" />
              <span className="hidden sm:inline">Create Invoice</span>
            </Link>
          </Button>
        </div>
      </DataTable.Toolbar>

      <DataTable.Content
        onRowClick={(row) => router.push(`/admin/invoices/${row.id}`)}
        emptyMessage="No invoices found."
      />
      <DataTable.Pagination pageSizes={[10, 20, 30, 50]} />
    </DataTable.Root>
  );
}
