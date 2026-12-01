"use server";

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { linkPayoutTransfer } from "@/features/payouts/link-transfer";
import { linkPayoutTransferSchema } from "@/features/payouts/schema";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminLinkPayoutTransferAction = adminActionClient
  .inputSchema(linkPayoutTransferSchema)
  .action(async ({ parsedInput }) => {
    const result = await linkPayoutTransfer({
      payoutId: parsedInput.payoutId,
      transferId: parsedInput.transferId,
      vatTreatment: parsedInput.amountIncludesVat
        ? "nl_vat_inclusive"
        : undefined,
    });

    if (result.kind === "rejected") throw new ActionError(result.reason);

    try {
      await reconcileCampaign(result.campaignId);
    } catch (error) {
      logger.error(
        {
          error,
          campaignId: result.campaignId,
          payoutId: result.payoutId,
        },
        "reconcileCampaign after linking a transfer threw",
      );
    }

    return {
      payoutId: result.payoutId,
      transferId: result.transferId,
      issuanceFailed: result.kind === "issuance_failed",
    };
  });
