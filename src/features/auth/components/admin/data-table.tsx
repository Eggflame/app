"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import type { z } from "zod";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { useDataTable } from "@/hooks/use-data-table";
import { columns, type schema } from "./columns";

interface DataTableProps {
  data: z.infer<typeof schema>[];
  basePath: string;
}

export function UsersDataTable({ data, basePath }: DataTableProps) {
  const router = useRouter();

  const columnsWithOrgOptions = useMemo(() => {
    const orgNames = [
      ...new Set(
        data.map((u) => u.organization).filter(Boolean) as string[],
      ),
    ].sort();

    return columns.map((col) =>
      col.id === "organization"
        ? {
            ...col,
            meta: {
              ...col.meta,
              options: orgNames.map((name) => ({ label: name, value: name })),
            },
          }
        : col,
    );
  }, [data]);

  const { table } = useDataTable({
    data,
    columns: columnsWithOrgOptions,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`${basePath}/${row.original.id}`)}
    >
      <DataTableToolbar table={table} />
    </DataTable>
  );
}
