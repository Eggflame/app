"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { ExternalLink } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
    id: "select",
    header: ({ table }) => (
      <div>
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all"
        />
      </div>
    ),
    cell: ({ row }) => (
      <div>
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select row"
        />
      </div>
    ),
    enableSorting: false,
    enableHiding: false,
    size: 32,
  },
  {
    id: "description",
    accessorKey: "description",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Description" />
    ),
    cell: ({ row }) => (
      <div className="font-medium">{row.original.description || "Invoice"}</div>
    ),
    meta: {
      label: "Description",
    },
  },
  {
    id: "creator",
    accessorFn: (row) => row.creator.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => <div>{row.original.creator.name}</div>,
    meta: {
      label: "Creator",
    },
  },
  {
    id: "amountDue",
    accessorKey: "amountDue",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" />
    ),
    cell: ({ row }) => (
      <div className="font-medium">
        {formatCurrency(row.original.amountDue, row.original.currency)}
      </div>
    ),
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
      const status = row.original.status;
      return (
        <Badge
          variant={
            status === "paid"
              ? "default"
              : status === "open"
                ? "secondary"
                : "destructive"
          }
          className="capitalize"
        >
          {status}
        </Badge>
      );
    },
    meta: {
      label: "Status",
      variant: "select",
      options: [
        { label: "Open", value: "open" },
        { label: "Paid", value: "paid" },
        { label: "Void", value: "void" },
      ],
    },
    enableColumnFilter: true,
  },
  {
    id: "dueDate",
    accessorKey: "dueDate",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Due Date" />
    ),
    cell: ({ row }) =>
      row.original.dueDate ? (
        <div className="text-muted-foreground">
          {format(new Date(row.original.dueDate), "MMM d, yyyy")}
        </div>
      ) : (
        "-"
      ),
    meta: {
      label: "Due Date",
    },
  },
  {
    id: "action",
    header: "",
    cell: ({ row }) => {
      const invoice = row.original;
      if (invoice.status === "open" && invoice.hostedInvoiceUrl) {
        return (
          <Button variant="outline" size="sm" asChild>
            <a
              href={invoice.hostedInvoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Pay <ExternalLink className="ml-1.5 h-3 w-3" />
            </a>
          </Button>
        );
      }
      if (invoice.status === "paid" && invoice.invoicePdf) {
        return (
          <Button variant="ghost" size="sm" asChild>
            <a
              href={invoice.invoicePdf}
              target="_blank"
              rel="noopener noreferrer"
            >
              PDF <ExternalLink className="ml-1.5 h-3 w-3" />
            </a>
          </Button>
        );
      }
      return null;
    },
    enableSorting: false,
    enableHiding: false,
  },
];

interface BrandInvoiceTableProps {
  data: EnrichedInvoice[];
}

export function BrandInvoiceTable({ data }: BrandInvoiceTableProps) {
  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [{ id: "dueDate", desc: true }],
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
