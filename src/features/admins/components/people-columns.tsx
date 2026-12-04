"use client";

import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { Badge } from "@/components/ui/badge";
import {
  InvitationActions,
  MemberActions,
} from "@/features/admins/components/people-columns-actions";
import type { ColumnDef } from "@/lib/table-features";
import { getInitials } from "@/lib/utils";

const ROLE_VARIANT: Record<string, "outline" | "secondary"> = {
  owner: "secondary",
};

export type Person =
  | {
      kind: "member";
      id: string;
      userId: string;
      name: string | null;
      email: string;
      role: string;
      status: "active" | "invited";
      date: Date | string;
    }
  | {
      kind: "invitation";
      id: string;
      name: null;
      email: string;
      role: string;
      status: "invited" | "expired" | "canceled";
      date: Date | string;
    };

export function createPeopleColumns(
  organizationId: string,
  onEditMember: (person: Extract<Person, { kind: "member" }>) => void,
): ColumnDef<Person>[] {
  return [
    {
      id: "person",
      accessorFn: (row) => row.name || row.email,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Member" />
      ),
      cell: ({ row }) => {
        const p = row.original;
        const initials = getInitials(
          p.name?.trim() || p.email.split("@")[0] || "",
        );
        const isInvitation = p.kind === "invitation";
        const isPendingMember = p.kind === "member" && p.status === "invited";

        return (
          <div className="flex items-center gap-3">
            <div
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-medium ${
                isInvitation
                  ? "bg-muted/50 text-muted-foreground border border-dashed"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <div
                  className={`truncate text-sm ${
                    isInvitation ? "text-muted-foreground" : "font-medium"
                  }`}
                >
                  {p.name || p.email}
                </div>
                {isPendingMember && <Badge variant="secondary">Invited</Badge>}
              </div>
              {p.name && (
                <div className="text-muted-foreground text-xs truncate">
                  {p.email}
                </div>
              )}
            </div>
          </div>
        );
      },
      meta: {
        label: "Member",
        placeholder: "Search people...",
        variant: "text",
        icon: Text,
      },
      enableColumnFilter: true,
    },
    {
      id: "role",
      accessorKey: "role",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Role" />
      ),
      cell: ({ row }) => (
        <Badge
          variant={ROLE_VARIANT[row.original.role] ?? "outline"}
          className="capitalize"
        >
          {row.original.role}
        </Badge>
      ),
    },
    {
      id: "date",
      accessorKey: "date",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Joined" />
      ),
      cell: ({ row }) =>
        row.original.status === "invited" ? (
          <span className="text-muted-foreground text-sm">
            Invited <DateCell date={row.original.date} />
          </span>
        ) : (
          <DateCell date={row.original.date} className="text-sm" />
        ),
    },
    {
      id: "actions",
      header: () => null,
      cell: ({ row }) => {
        const person = row.original;
        return person.kind === "member" ? (
          <MemberActions
            person={person}
            organizationId={organizationId}
            onEdit={() => onEditMember(person)}
          />
        ) : (
          <InvitationActions person={person} />
        );
      },
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
