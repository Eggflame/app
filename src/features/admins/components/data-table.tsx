"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import type { z } from "zod";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { useEntityModal } from "@/components/shared/entity-modal";
import { Button } from "@/components/ui/button";
import { useDataTable } from "@/hooks/use-data-table";
import { columns, type schema } from "./columns";

interface DataTableProps {
  data: z.infer<typeof schema>[];
  basePath: string;
  organizationType: "brand" | "creator";
}

export function OrganizationsDataTable({
  data,
  basePath,
  organizationType,
}: DataTableProps) {
  const router = useRouter();
  const { openModal } = useEntityModal();

  const filteredColumns = useMemo(
    () =>
      columns.filter((col) => {
        if (col.id === "type") return false;
        if (organizationType === "brand" && col.id === "stripeStatus")
          return false;
        return true;
      }),
    [organizationType],
  );

  const { table } = useDataTable({
    data,
    columns: filteredColumns,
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
      <DataTableToolbar table={table}>
        {organizationType === "brand" ? (
          <Button size="sm" asChild>
            <Link href="/admin/brands/new">
              <Plus data-icon="inline-start" />
              Add brand
            </Link>
          </Button>
        ) : (
          <Button size="sm" onClick={() => openModal(organizationType)}>
            <Plus data-icon="inline-start" />
            Add {organizationType}
          </Button>
        )}
      </DataTableToolbar>
    </DataTable>
  );
}
