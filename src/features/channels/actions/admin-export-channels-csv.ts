"use server";

import { buildCsv } from "@/lib/csv";
import { db } from "@/lib/prisma";
import { adminActionClient } from "@/lib/safe-action";

export const adminExportChannelsCsvAction = adminActionClient.action(
  async () => {
    const channels = await db.channel.findMany({
      include: {
        organization: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const headers = ["Platform", "Handle", "URL", "Organization", "Created At"];

    const rows = channels.map((ch) => [
      ch.platform,
      ch.handle ?? "",
      ch.url ?? "",
      ch.organization?.name ?? "",
      ch.createdAt.toISOString(),
    ]);

    return { csv: buildCsv(headers, rows) };
  },
);
