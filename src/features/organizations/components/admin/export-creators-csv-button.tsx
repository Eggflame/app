"use client";

import { useAction } from "next-safe-action/hooks";
import { ExportCsvButton } from "@/components/shared/export-csv-button";
import { adminExportCreatorsCsvAction } from "@/features/organizations/actions/admin-export-creators-csv";

export function ExportCreatorsCsvButton() {
  const { executeAsync } = useAction(adminExportCreatorsCsvAction);

  return (
    <ExportCsvButton
      fetchCsv={async () => {
        const result = await executeAsync();
        return result?.data?.csv ?? "";
      }}
      filenamePrefix="creators"
    />
  );
}
