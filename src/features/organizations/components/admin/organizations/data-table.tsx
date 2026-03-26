"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import type { z } from "zod";
import { DataTable } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import { useEntityModal } from "@/components/shared/entity-modal";
import { columns, type Organization, type schema } from "./columns";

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

  return (
    <DataTable.Root<Organization> data={data} columns={columns}>
      <DataTable.Toolbar>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <DataTable.Search placeholder={`Filter ${organizationType}s...`} />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => openModal(organizationType)}
            >
              <Plus data-icon="inline-start" />
              Add {organizationType}
            </Button>
          </div>
        </div>
      </DataTable.Toolbar>

      <DataTable.Content<Organization>
        onRowClick={(row) => router.push(`${basePath}/${row.id}`)}
      />
      <DataTable.Pagination />
    </DataTable.Root>
  );
}
