"use server";

import { z } from "zod";
import {
  createCampaign,
  getCampaignWithBrandAndLineItems,
} from "@/features/campaigns/db";
import { toMajor } from "@/lib/money";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminDuplicateCampaignAction = adminActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput }) => {
    const source = await getCampaignWithBrandAndLineItems(parsedInput.id);

    if (!source) {
      throw new ActionError("Campaign not found");
    }

    const campaign = await createCampaign(source.brandId, {
      name: `${source.name} (copy)`,
      brief: source.brief ?? undefined,
      status: "draft",
      platformFeeAmount: toMajor(source.platformFeeAmount),
      lineItems: source.lineItems.map((item) => ({
        description: item.description,
        amount: toMajor(item.amount),
        creatorId: item.creatorId,
      })),
    });

    return { campaign };
  });
