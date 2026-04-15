"use server";

import { z } from "zod";
import { canDeleteOrganization } from "@/features/organizations/db";
import { db } from "@/lib/prisma";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkDeleteOrganizationsAction = adminActionClient
  .inputSchema(
    z.object({
      ids: z.array(z.string()).min(1),
    }),
  )
  .action(async ({ parsedInput }) => {
    const deleted: string[] = [];
    const skipped: { id: string; name: string; reason: string }[] = [];

    const orgs = await db.organization.findMany({
      where: { id: { in: parsedInput.ids } },
      select: { id: true, name: true, type: true },
    });

    const orgMap = new Map(orgs.map((o) => [o.id, o]));

    for (const id of parsedInput.ids) {
      const org = orgMap.get(id);
      if (!org) continue;

      const { success, message } = await canDeleteOrganization(id);
      if (!success) {
        skipped.push({ id, name: org.name, reason: message });
        continue;
      }

      await db.$transaction(async (tx) => {
        await tx.campaign.deleteMany({ where: { brandId: id } });
        await tx.organization.delete({ where: { id } });
      });
      deleted.push(id);
    }

    return { deleted, skipped };
  });
