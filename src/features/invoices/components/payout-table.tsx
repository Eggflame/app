"use client";

import type { ColumnDef } from "@tanstack/react-table";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { EnrichedInvoice } from "@/features/invoices/db";

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

const columns: ColumnDef<EnrichedInvoice>[] = [
  {
    accessorKey: "description",
    header: "Description",
    cell: ({ row }) => (
      <div className="font-medium">{row.original.description || "Payout"}</div>
    ),
  },
  {
    accessorKey: "brand",
    header: "From",
    cell: ({ row }) => <div>{row.original.brand.name}</div>,
  },
  {
    accessorKey: "campaign",
    header: "Campaign",
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {row.original.campaign?.name || "-"}
      </div>
    ),
  },
  {
    accessorKey: "creatorAmount",
    header: "Amount",
    cell: ({ row }) => {
      const invoice = row.original;
      if (invoice.transfer) {
        return (
          <div className="font-medium">
            {formatCurrency(invoice.transfer.amount, invoice.transfer.currency)}
          </div>
        );
      }
      // Show expected amount based on fee calculation
      const expectedCents = Math.round(
        invoice.amountDue * (1 - invoice.platformFeeRate / 100),
      );
      return (
        <div className="font-medium text-muted-foreground">
          ~{formatCurrency(expectedCents, invoice.currency)}
        </div>
      );
    },
  },
  {
    accessorKey: "status",
    header: "Status",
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
  },
  {
    accessorKey: "date",
    header: "Date",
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
  },
];

interface PayoutTableProps {
  data: EnrichedInvoice[];
}

export function PayoutTable({ data }: PayoutTableProps) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const table = useReactTable({
    data,
    columns,
    state: { sorting, pagination },
    getRowId: (row) => row.id,
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center"
                >
                  No payouts yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {table.getPageCount() > 1 && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-sm text-muted-foreground">
            Page {table.getState().pagination.pageIndex + 1} of{" "}
            {table.getPageCount()}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
