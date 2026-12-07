"use client";

import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { MemberActionsCell } from "@/features/platform/components/members-columns-cells";
import type { PlatformMember } from "@/features/platform/db";
import type { ColumnDef } from "@/lib/table-features";

export function createMembersColumns(
  onEdit: (member: PlatformMember) => void,
): ColumnDef<PlatformMember>[] {
  return [
    {
      id: "name",
      accessorFn: (row) => `${row.name} ${row.email}`,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Member" />
      ),
      cell: ({ row }) => (
        <IdentityCell
          primary={row.original.name}
          secondary={row.original.email}
        />
      ),
      meta: {
        label: "Member",
        placeholder: "Search members...",
        variant: "text",
        icon: Text,
      },
      enableColumnFilter: true,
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
          kind="member"
        />
      ),
      enableSorting: false,
      size: 112,
      meta: { label: "Status" },
    },
    {
      id: "createdAt",
      accessorKey: "createdAt",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Joined" />
      ),
      cell: ({ row }) => <DateCell date={row.original.createdAt} />,
      size: 130,
      meta: { label: "Joined", hideOnMobile: true },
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
      size: 56,
    },
  ];
}
