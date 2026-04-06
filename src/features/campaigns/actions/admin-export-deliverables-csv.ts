"use server";

import { buildCsv } from "@/lib/csv";
import { db } from "@/lib/prisma";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportDeliverablesCsvAction = adminActionClient.action(
  async () => {
    const deliverables = await db.deliverable.findMany({
      include: {
        campaign: { select: { name: true } },
        creator: { select: { name: true } },
        channel: { select: { platform: true, handle: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const headers = [
      "Title",
      "Status",
      "Campaign",
      "Creator",
      "Channel",
      "Amount",
      "Due Date",
      "Created At",
    ];

    const rows = deliverables.map((d) => [
      d.title,
      d.status,
      d.campaign?.name ?? "",
      d.creator?.name ?? "",
      d.channel
        ? `${d.channel.platform}${d.channel.handle ? ` (${d.channel.handle})` : ""}`
        : "",
      d.amount?.toString() ?? "",
      d.dueDate?.toISOString() ?? "",
      d.createdAt.toISOString(),
    ]);

    return { csv: buildCsv(headers, rows) };
  },
);
