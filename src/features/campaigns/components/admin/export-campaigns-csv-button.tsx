"use client";

import { useAction } from "next-safe-action/hooks";
import { ExportCsvButton } from "@/components/shared/export-csv-button";
import { adminExportCampaignsCsvAction } from "@/features/campaigns/actions/admin-export-campaigns-csv";

export function ExportCampaignsCsvButton() {
  const { executeAsync } = useAction(adminExportCampaignsCsvAction);

  return (
    <ExportCsvButton
      fetchCsv={async () => {
        const result = await executeAsync();
        return result?.data?.csv ?? "";
      }}
      filenamePrefix="campaigns"
    />
  );
}
