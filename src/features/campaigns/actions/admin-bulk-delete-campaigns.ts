"use server";

import { z } from "zod";
import { db } from "@/lib/prisma";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkDeleteCampaignsAction = adminActionClient
  .inputSchema(
    z.object({
      ids: z.array(z.string()).min(1),
    }),
  )
  .action(async ({ parsedInput }) => {
    const campaigns = await db.campaign.findMany({
      where: { id: { in: parsedInput.ids } },
      select: { id: true, name: true, status: true },
    });

    const draft = campaigns.filter((c) => c.status === "draft");
    const skipped = campaigns.filter((c) => c.status !== "draft");

    if (draft.length > 0) {
      await db.campaign.deleteMany({
        where: { id: { in: draft.map((c) => c.id) } },
      });
    }

    return {
      deleted: draft.map((c) => c.id),
      skipped: skipped.map((c) => ({
        id: c.id,
        name: c.name,
        reason: `Campaign is ${c.status}, only draft campaigns can be deleted`,
      })),
    };
  });
