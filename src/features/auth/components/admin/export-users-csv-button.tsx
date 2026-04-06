"use client";

import { useAction } from "next-safe-action/hooks";
import { ExportCsvButton } from "@/components/shared/export-csv-button";
import { adminExportUsersCsvAction } from "@/features/auth/actions/admin-export-users-csv";

export function ExportUsersCsvButton() {
  const { executeAsync } = useAction(adminExportUsersCsvAction);

  return (
    <ExportCsvButton
      fetchCsv={async () => {
        const result = await executeAsync();
        return result?.data?.csv ?? "";
      }}
      filenamePrefix="users"
    />
  );
}
