"use server";

import { z } from "zod";
import { voidRevertCampaign } from "@/features/campaigns/void-revert";
import {
  getInvoiceById,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import {
  extractStripeInvoiceFields,
  voidStripeInvoice,
} from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import { hasReleasedPayoutForCampaign } from "@/features/payouts/db";
import {
  linkUnrecordedTransfers,
  UNCONFIRMED_TRANSFER_MESSAGE,
} from "@/features/payouts/unrecorded-transfers";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

const schema = z.object({ invoiceId: z.string().min(1) });

const VOIDABLE_STATUSES = ["open", "uncollectible"] as const;

export const adminVoidInvoiceAction = adminActionClient
  .inputSchema(schema)
  .action(async ({ parsedInput: { invoiceId } }) => {
    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) throw new ActionError("Invoice not found");

    const synced = await syncInvoiceFromStripe(invoice.stripeInvoiceId);
    if (!synced) throw new ActionError("Invoice not found");
    if (
      !synced.stripeInvoiceStatus ||
      !(VOIDABLE_STATUSES as readonly string[]).includes(
        synced.stripeInvoiceStatus,
      )
    ) {
      throw new ActionError(
        `Invoice is ${synced.stripeInvoiceStatus ?? "unknown"} and cannot be voided`,
      );
    }

    if (await hasReleasedPayoutForCampaign(invoice.campaignId)) {
      throw new ActionError(
        "This invoice cannot be voided because a creator payout was already released.",
      );
    }

    const unrecorded = await linkUnrecordedTransfers(invoice.campaignId);
    if (unrecorded.kind === "linked") {
      throw new ActionError(
        "This invoice cannot be voided because a creator payout was already released.",
      );
    }
    if (unrecorded.kind === "unconfirmed") {
      throw new ActionError(UNCONFIRMED_TRANSFER_MESSAGE);
    }

    const idem = stripeIdempotencyKey("invoice", invoiceId, {
      step: "admin-void",
    });
    const voided = await voidStripeInvoice(invoice.stripeInvoiceId, idem);

    await updateInvoiceStripeFields(
      invoiceId,
      extractStripeInvoiceFields(voided),
    );

    const revert = await voidRevertCampaign(invoice.campaignId);
    if (revert.kind === "failed") {
      throw new ActionError(
        `Invoice voided, but the campaign could not return to draft. ${revert.reason}`,
      );
    }

    logger.info(
      { invoiceId, campaignId: invoice.campaignId, revert: revert.kind },
      "Invoice voided by admin",
    );
    return { ok: true, reverted: revert.kind === "reverted" };
  });
