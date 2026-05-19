"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { Checkbox } from "@/components/ui/checkbox";
import type { AdminNotificationItem } from "@/features/notifications/db";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<string, string> = {
  invoice_paid: "Invoice paid",
  invoice_past_due: "Invoice past due",
  transfer_failed: "Transfer failed",
  self_billing_failed: "Self-billing failed",
  creator_verified: "Creator verified",
  generic: "Notification",
};

export const columns: ColumnDef<AdminNotificationItem>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected()
            ? true
            : table.getIsSomePageRowsSelected()
              ? "indeterminate"
              : false
        }
        onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(v) => row.toggleSelected(!!v)}
        aria-label="Select notification"
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 32,
  },
  {
    id: "status",
    accessorFn: (row) => (row.readAt ? "read" : "unread"),
    header: ({ column }) => <DataTableColumnHeader column={column} label="" />,
    cell: ({ row }) => (
      <span
        role="img"
        aria-label={row.original.readAt ? "Read" : "Unread"}
        className={cn(
          "block h-2 w-2 rounded-full",
          row.original.readAt ? "bg-transparent" : "bg-primary",
        )}
      />
    ),
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    enableSorting: false,
    size: 24,
    meta: {
      label: "Status",
      variant: "multiSelect",
      options: [
        { label: "Unread", value: "unread" },
        { label: "Read", value: "read" },
      ],
    },
    enableColumnFilter: true,
  },
  {
    id: "type",
    accessorFn: (row) => TYPE_LABELS[row.type] ?? row.type,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Type" />
    ),
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground">
        {TYPE_LABELS[row.original.type] ?? row.original.type}
      </span>
    ),
    meta: { label: "Type" },
  },
  {
    id: "title",
    accessorFn: (row) => row.title,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Notification" />
    ),
    cell: ({ row }) => (
      <div className="max-w-xl">
        <div
          className={cn(
            "text-sm",
            row.original.readAt ? "text-muted-foreground" : "font-medium",
          )}
        >
          {row.original.title}
        </div>
        {row.original.body && (
          <div className="mt-0.5 whitespace-pre-wrap text-xs text-muted-foreground">
            {row.original.body}
          </div>
        )}
      </div>
    ),
    meta: {
      label: "Notification",
      placeholder: "Search notifications...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "createdAt",
    accessorFn: (row) => row.createdAt,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Received" />
    ),
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground">
        {formatDateTime(row.original.createdAt)}
      </span>
    ),
    meta: { label: "Received" },
  },
];
