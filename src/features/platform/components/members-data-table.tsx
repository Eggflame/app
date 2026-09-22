"use client";

import { Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { InviteMemberDialog } from "@/features/admins/components/invite-member-dialog";
import { EditUserDialog } from "@/features/auth/components/admin/edit-user-dialog";
import type { PlatformMember } from "@/features/platform/db";
import { useDataTable } from "@/hooks/use-data-table";
import { createMembersColumns } from "./members-columns";

type Props = {
  data: PlatformMember[];
  organizationId: string;
};

type EditTarget = {
  id: string;
  name: string | null;
  email: string;
};

export function MembersDataTable({ data, organizationId }: Props) {
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);

  const openEditor = useCallback(
    (member: PlatformMember) =>
      setEditTarget({
        id: member.userId,
        name: member.name,
        email: member.email,
      }),
    [],
  );

  const columns = useMemo(() => createMembersColumns(openEditor), [openEditor]);

  const { table } = useDataTable({
    data,
    columns,
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <>
      <DataTable table={table} onRowClick={(row) => openEditor(row.original)}>
        <DataTableToolbar table={table}>
          <InviteMemberDialog organizationId={organizationId} userRole="admin">
            <Button size="sm">
              <Plus data-icon="inline-start" />
              Invite member
            </Button>
          </InviteMemberDialog>
        </DataTableToolbar>
      </DataTable>
      <EditUserDialog
        user={editTarget}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      />
    </>
  );
}
