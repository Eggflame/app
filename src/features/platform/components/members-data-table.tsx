"use client";

import { Plus } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { InviteMemberDialog } from "@/features/admins/components/invite-member-dialog";
import type { PlatformMember } from "@/features/platform/db";
import { useDataTable } from "@/hooks/use-data-table";
import { columns } from "./members-columns";

type Props = {
  data: PlatformMember[];
  organizationId: string;
};

export function MembersDataTable({ data, organizationId }: Props) {
  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable table={table}>
      <DataTableToolbar table={table}>
        <InviteMemberDialog organizationId={organizationId} userRole="admin">
          <Button size="sm">
            <Plus data-icon="inline-start" />
            Invite member
          </Button>
        </InviteMemberDialog>
      </DataTableToolbar>
    </DataTable>
  );
}
