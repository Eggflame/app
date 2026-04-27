"use client";

import { Plus } from "lucide-react";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { useDataTable } from "@/hooks/use-data-table";
import { InviteMemberDialog } from "./invite-member-dialog";
import type { Invitation } from "./invitations-columns";
import type { Member } from "./members-columns";
import { createPeopleColumns, type Person } from "./people-columns";

interface PeopleDataTableProps {
  members: Member[];
  invitations: Invitation[];
  organizationId: string;
}

function invitationStatusToPersonStatus(
  status: string,
): "invited" | "expired" | "canceled" | null {
  if (status === "pending") return "invited";
  if (status === "expired") return "expired";
  if (status === "canceled") return "canceled";
  return null;
}

export function PeopleDataTable({
  members,
  invitations,
  organizationId,
}: PeopleDataTableProps) {
  const data = useMemo<Person[]>(() => {
    const memberRows: Person[] = members.map((m) => ({
      kind: "member",
      id: m.id,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      status: "active",
      date: m.createdAt,
    }));

    const invitationRows: Person[] = invitations
      .map((inv): Person | null => {
        const status = invitationStatusToPersonStatus(inv.status);
        if (!status) return null;
        return {
          kind: "invitation",
          id: inv.id,
          name: null,
          email: inv.email,
          role: inv.role || "member",
          status,
          date: inv.createdAt,
        };
      })
      .filter((row): row is Person => row !== null);

    return [...memberRows, ...invitationRows];
  }, [members, invitations]);

  const columns = useMemo(
    () => createPeopleColumns(organizationId),
    [organizationId],
  );

  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [{ id: "date", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => `${row.kind}:${row.id}`,
  });

  return (
    <DataTable table={table}>
      <DataTableToolbar table={table}>
        <InviteMemberDialog organizationId={organizationId}>
          <Button size="sm">
            <Plus data-icon="inline-start" />
            <span className="hidden sm:inline">Invite Member</span>
          </Button>
        </InviteMemberDialog>
      </DataTableToolbar>
    </DataTable>
  );
}
