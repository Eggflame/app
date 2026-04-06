"use server";

import { getAllCampaignsWithRelations } from "@/features/campaigns/db";
import { buildCsv } from "@/lib/csv";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportCampaignsCsvAction = adminActionClient.action(
  async () => {
    const campaigns = await getAllCampaignsWithRelations();

    const headers = [
      "Name",
      "Status",
      "Brand",
      "Creator",
      "Budget",
      "Start Date",
      "End Date",
      "Created At",
    ];

    const rows = campaigns.map((c) => [
      c.name,
      c.status,
      c.brand?.name ?? "",
      c.creator?.name ?? "",
      c.budget?.toString() ?? "",
      c.startDate?.toISOString() ?? "",
      c.endDate?.toISOString() ?? "",
      c.createdAt.toISOString(),
    ]);

    return { csv: buildCsv(headers, rows) };
  },
);
