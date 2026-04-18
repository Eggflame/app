"use client";

import { Plus } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { useDataTable } from "@/hooks/use-data-table";
import { InviteMemberDialog } from "./invite-member-dialog";
import { MembersActionBar } from "./members-action-bar";
import { createColumns, type Member } from "./members-columns";

interface MembersDataTableProps {
  members: Member[];
  organizationId: string;
}

export function MembersDataTable({
  members,
  organizationId,
}: MembersDataTableProps) {
  const columns = createColumns(organizationId);

  const { table } = useDataTable({
    data: members,
    columns,
    pageCount: Math.ceil(members.length / 10),
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      actionBar={
        <MembersActionBar table={table} organizationId={organizationId} />
      }
    >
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
