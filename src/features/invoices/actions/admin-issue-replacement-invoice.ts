"use server";

import { z } from "zod";
import { issueReplacementInvoice } from "@/features/campaigns/replacement-invoice";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const schema = z.object({ campaignId: z.string().min(1) });

export const adminIssueReplacementInvoiceAction = adminActionClient
  .inputSchema(schema)
  .action(async ({ parsedInput: { campaignId } }) => {
    const result = await issueReplacementInvoice(campaignId);
    if (result.kind === "failed") throw new ActionError(result.reason);

    return { id: result.invoice.id };
  });
