"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Badge } from "@/components/ui/badge";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { useDataTable } from "@/hooks/use-data-table";

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

const columns: ColumnDef<EnrichedInvoice>[] = [
  {
    id: "description",
    accessorKey: "description",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Description" />
    ),
    cell: ({ row }) => (
      <div className="font-medium">{row.original.description || "Payout"}</div>
    ),
    meta: {
      label: "Description",
    },
  },
  {
    id: "brand",
    accessorFn: (row) => row.brand.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="From" />
    ),
    cell: ({ row }) => <div>{row.original.brand.name}</div>,
    meta: {
      label: "From",
    },
  },
  {
    id: "campaign",
    accessorFn: (row) => row.campaign?.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Campaign" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {row.original.campaign?.name || "-"}
      </div>
    ),
    meta: {
      label: "Campaign",
    },
  },
  {
    id: "creatorAmount",
    accessorKey: "amountDue",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" />
    ),
    cell: ({ row }) => {
      const invoice = row.original;
      if (invoice.transfer) {
        return (
          <div className="font-medium">
            {formatCurrency(invoice.transfer.amount, invoice.transfer.currency)}
          </div>
        );
      }
      const expectedCents = Math.round(
        invoice.amountDue * (1 - invoice.platformFeeRate / 100),
      );
      return (
        <div className="font-medium text-muted-foreground">
          ~{formatCurrency(expectedCents, invoice.currency)}
        </div>
      );
    },
    meta: {
      label: "Amount",
    },
  },
  {
    id: "status",
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => {
      const invoice = row.original;

      if (invoice.transfer) {
        return <Badge variant="default">Completed</Badge>;
      }
      if (invoice.status === "paid") {
        return <Badge variant="outline">Processing</Badge>;
      }
      return <Badge variant="secondary">Awaiting payment</Badge>;
    },
    meta: {
      label: "Status",
    },
  },
  {
    id: "date",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Date" />
    ),
    cell: ({ row }) => {
      const invoice = row.original;
      if (invoice.transfer) {
        return (
          <div className="text-muted-foreground">
            {format(new Date(invoice.transfer.created), "MMM d, yyyy")}
          </div>
        );
      }
      return (
        <div className="text-muted-foreground">
          {format(new Date(invoice.createdAt), "MMM d, yyyy")}
        </div>
      );
    },
    meta: {
      label: "Date",
    },
  },
];

interface PayoutTableProps {
  data: EnrichedInvoice[];
}

export function PayoutTable({ data }: PayoutTableProps) {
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
    <DataTable table={table}>
      <DataTableToolbar table={table} />
    </DataTable>
  );
}
