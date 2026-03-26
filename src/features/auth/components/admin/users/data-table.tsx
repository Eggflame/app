"use client";

import { useRouter } from "next/navigation";
import type { z } from "zod";
import { DataTable } from "@/components/shared/data-table";
import { columns, type schema, type User } from "./columns";

interface DataTableProps {
  data: z.infer<typeof schema>[];
  basePath: string;
}

export function UsersDataTable({ data, basePath }: DataTableProps) {
  const router = useRouter();

  return (
    <DataTable.Root data={data} columns={columns}>
      <DataTable.Toolbar>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <DataTable.Search placeholder="Filter users..." />
          <div className="flex items-center gap-2">
            <DataTable.ColumnToggle />
          </div>
        </div>
      </DataTable.Toolbar>

      <DataTable.Content<User>
        onRowClick={(row) => router.push(`${basePath}/${row.id}`)}
      />
      <DataTable.Pagination />
    </DataTable.Root>
  );
}
