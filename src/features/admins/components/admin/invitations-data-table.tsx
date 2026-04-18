"use client";

import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { useDataTable } from "@/hooks/use-data-table";
import { InvitationsActionBar } from "./invitations-action-bar";
import { columns, type Invitation } from "./invitations-columns";

interface InvitationsDataTableProps {
  invitations: Invitation[];
}

export function InvitationsDataTable({
  invitations,
}: InvitationsDataTableProps) {
  const { table } = useDataTable({
    data: invitations,
    columns,
    pageCount: Math.ceil(invitations.length / 10),
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable table={table} actionBar={<InvitationsActionBar table={table} />}>
      <DataTableToolbar table={table} />
    </DataTable>
  );
}
