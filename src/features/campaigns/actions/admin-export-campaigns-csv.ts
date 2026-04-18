"use server";

import { getAllCampaignsWithRelations } from "@/features/campaigns/db";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportCampaignsCsvAction = adminActionClient.action(
  async () => {
    const campaigns = await getAllCampaignsWithRelations();

    const headers = ["Name", "Status", "Brand", "Created At"];

    const rows = campaigns.map((c) => [
      c.name,
      c.status,
      c.brand?.organization.name ?? "",
      c.createdAt.toISOString(),
    ]);

    return { csv: buildCsv(headers, rows) };
  },
);
