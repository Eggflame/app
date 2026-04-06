"use client";

import { useAction } from "next-safe-action/hooks";
import { ExportCsvButton } from "@/components/shared/export-csv-button";
import { adminExportBrandsCsvAction } from "@/features/organizations/actions/admin-export-brands-csv";

export function ExportBrandsCsvButton() {
  const { executeAsync } = useAction(adminExportBrandsCsvAction);

  return (
    <ExportCsvButton
      fetchCsv={async () => {
        const result = await executeAsync();
        return result?.data?.csv ?? "";
      }}
      filenamePrefix="brands"
    />
  );
}
