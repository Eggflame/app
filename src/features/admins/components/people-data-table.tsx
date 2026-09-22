"use client";

import { Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { EditUserDialog } from "@/features/auth/components/admin/edit-user-dialog";
import { useDataTable } from "@/hooks/use-data-table";
import type { Invitation } from "./invitations-columns";
import { InviteMemberDialog } from "./invite-member-dialog";
import type { Member } from "./members-columns";
import { createPeopleColumns, type Person } from "./people-columns";

interface PeopleDataTableProps {
  members: Member[];
  invitations: Invitation[];
  organizationId: string;
  emailLocked?: boolean;
}

function invitationStatusToPersonStatus(
  status: string,
): "invited" | "expired" | "canceled" | null {
  if (status === "pending") return "invited";
  if (status === "expired") return "expired";
  if (status === "canceled") return "canceled";
  return null;
}

type EditTarget = {
  id: string;
  name: string | null;
  email: string;
};

export function PeopleDataTable({
  members,
  invitations,
  organizationId,
  emailLocked,
}: PeopleDataTableProps) {
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);

  const data = useMemo<Person[]>(() => {
    const memberRows: Person[] = members.map((m) => ({
      kind: "member",
      id: m.id,
      userId: m.user.id,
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

  const openEditor = useCallback(
    (person: Extract<Person, { kind: "member" }>) =>
      setEditTarget({
        id: person.userId,
        name: person.name,
        email: person.email,
      }),
    [],
  );

  const columns = useMemo(
    () => createPeopleColumns(organizationId, openEditor),
    [organizationId, openEditor],
  );

  const { table } = useDataTable({
    data,
    columns,
    initialState: {
      sorting: [{ id: "date", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => `${row.kind}:${row.id}`,
  });

  return (
    <>
      <DataTable
        table={table}
        onRowClick={(row) => {
          if (row.original.kind === "member") openEditor(row.original);
        }}
        isRowClickable={(row) => row.original.kind === "member"}
      >
        <DataTableToolbar table={table}>
          <InviteMemberDialog organizationId={organizationId}>
            <Button size="sm">
              <Plus data-icon="inline-start" />
              Invite member
            </Button>
          </InviteMemberDialog>
        </DataTableToolbar>
      </DataTable>
      <EditUserDialog
        user={editTarget}
        emailLocked={emailLocked}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      />
    </>
  );
}
