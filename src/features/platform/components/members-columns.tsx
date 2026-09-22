"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { MemberActionsCell } from "@/features/platform/components/members-columns-cells";
import type { PlatformMember } from "@/features/platform/db";
import { formatDate } from "@/lib/format";

export function createMembersColumns(
  onEdit: (member: PlatformMember) => void,
): ColumnDef<PlatformMember>[] {
  return [
    {
      id: "name",
      accessorKey: "name",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Name" />
      ),
      cell: ({ row }) => <div className="font-medium">{row.original.name}</div>,
      meta: {
        label: "Name",
        placeholder: "Search members...",
        variant: "text",
        icon: Text,
      },
      enableColumnFilter: true,
    },
    {
      id: "email",
      accessorKey: "email",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Email" />
      ),
      cell: ({ row }) => (
        <div className="text-muted-foreground">{row.original.email}</div>
      ),
      enableSorting: false,
      meta: { label: "Email" },
    },
    {
      id: "emailVerified",
      accessorKey: "emailVerified",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" />
      ),
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.emailVerified ? "active" : "pending"}
        />
      ),
      enableSorting: false,
      meta: { label: "Status" },
    },
    {
      id: "createdAt",
      accessorKey: "createdAt",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Joined" />
      ),
      cell: ({ row }) => (
        <div className="text-muted-foreground">
          {formatDate(row.original.createdAt)}
        </div>
      ),
      meta: { label: "Joined" },
    },
    {
      id: "actions",
      cell: ({ row }) => (
        <MemberActionsCell
          member={row.original}
          onEdit={() => onEdit(row.original)}
        />
      ),
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
