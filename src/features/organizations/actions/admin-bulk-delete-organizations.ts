"use server";

import { z } from "zod";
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

    for (const id of parsedInput.ids) {
      const org = await db.organization.findUnique({
        where: { id },
        select: { id: true, name: true, type: true },
      });

      if (!org) continue;

      // Check for active campaigns (as brand)
      const activeCampaigns = await db.campaign.count({
        where: {
          brandId: id,
          status: { in: ["active", "completed"] },
        },
      });

      if (activeCampaigns > 0) {
        skipped.push({
          id,
          name: org.name,
          reason: `Has ${activeCampaigns} active/completed campaign${activeCampaigns !== 1 ? "s" : ""}`,
        });
        continue;
      }

      // Check for active campaigns (as creator via line items)
      const creatorActiveCampaigns = await db.campaign.count({
        where: {
          lineItems: { some: { creatorId: id } },
          status: { in: ["active", "completed"] },
        },
      });

      if (creatorActiveCampaigns > 0) {
        skipped.push({
          id,
          name: org.name,
          reason: `Has ${creatorActiveCampaigns} active/completed campaign${creatorActiveCampaigns !== 1 ? "s" : ""}`,
        });
        continue;
      }

      // Check for invoices
      const invoiceCount = await db.invoice.count({
        where: { brandId: id },
      });

      if (invoiceCount > 0) {
        skipped.push({
          id,
          name: org.name,
          reason: `Has ${invoiceCount} invoice${invoiceCount !== 1 ? "s" : ""}`,
        });
        continue;
      }

      // Check for payouts (via line items)
      const payoutCount = await db.payout.count({
        where: {
          lineItem: { creatorId: id },
        },
      });

      if (payoutCount > 0) {
        skipped.push({
          id,
          name: org.name,
          reason: `Has ${payoutCount} payout${payoutCount !== 1 ? "s" : ""}`,
        });
        continue;
      }

      // Safe to delete — remove draft campaigns first, then the org
      await db.campaign.deleteMany({ where: { brandId: id } });
      await db.organization.delete({ where: { id } });
      deleted.push(id);
    }

    return { deleted, skipped };
  });
