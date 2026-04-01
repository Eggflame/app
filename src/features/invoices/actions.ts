"use server";

import { PLATFORM_FEE_PERCENT } from "@/consts";
import {
  createInvoiceRecord,
  enrichInvoice,
  enrichInvoices,
  getAllInvoices,
  getInvoiceById,
  updateInvoiceTransfer,
} from "@/features/invoices/db";
import {
  bulkReleasePayoutsSchema,
  createInvoiceSchema,
  releasePayoutSchema,
} from "@/features/invoices/schema";
import {
  createStripeInvoice,
  createStripeTransfer,
  getStripeInvoice,
} from "@/features/invoices/stripe";
import { getOrganizationById } from "@/features/organizations/db";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/server-actions";

export const adminCreateInvoiceAction = adminActionClient
  .inputSchema(createInvoiceSchema)
  .action(async ({ parsedInput }) => {
    const { brandId, creatorId, amount, campaignId, description, dueDate } =
      parsedInput;

    // Validate brand
    const brand = await getOrganizationById(brandId);
    if (!brand || brand.type !== "brand") {
      throw new ActionError("Brand organization not found");
    }
    if (!brand.stripeCustomerId) {
      throw new ActionError("Brand does not have a Stripe customer set up");
    }

    // Validate creator
    const creator = await getOrganizationById(creatorId);
    if (!creator || creator.type !== "creator") {
      throw new ActionError("Creator organization not found");
    }
    if (!creator.stripeAccountId) {
      throw new ActionError(
        "Creator does not have a Stripe account set up",
      );
    }

    const amountCents = Math.round(amount * 100);

    const invoiceDescription =
      description || `Invoice for ${creator.name} — Campaign work`;

    // Create and finalize the Stripe invoice
    const stripeInvoice = await createStripeInvoice({
      stripeCustomerId: brand.stripeCustomerId,
      amountCents,
      description: invoiceDescription,
      dueDate,
    });

    // Store the thin mapping
    const invoice = await createInvoiceRecord({
      stripeInvoiceId: stripeInvoice.id,
      platformFeeRate: PLATFORM_FEE_PERCENT,
      brandId,
      creatorId,
      campaignId: campaignId || undefined,
    });

    logger.info(
      {
        invoiceId: invoice.id,
        stripeInvoiceId: stripeInvoice.id,
        brandId,
        creatorId,
      },
      "Invoice created and sent to brand",
    );

    return { id: invoice.id, stripeInvoiceId: stripeInvoice.id };
  });

export const adminReleasePayoutAction = adminActionClient
  .inputSchema(releasePayoutSchema)
  .action(async ({ parsedInput }) => {
    const { invoiceId } = parsedInput;

    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) {
      throw new ActionError("Invoice not found");
    }

    if (invoice.stripeTransferId) {
      throw new ActionError("Payout has already been released for this invoice");
    }

    // Verify invoice is paid on Stripe
    const stripeInvoice = await getStripeInvoice(invoice.stripeInvoiceId);
    if (stripeInvoice.status !== "paid") {
      throw new ActionError(
        `Invoice is not paid yet (status: ${stripeInvoice.status})`,
      );
    }

    // Calculate creator amount
    const totalAmountCents = stripeInvoice.amount_paid;
    const platformFeeCents = Math.round(
      totalAmountCents * (invoice.platformFeeRate / 100),
    );
    const creatorAmountCents = totalAmountCents - platformFeeCents;

    if (!invoice.creator.stripeAccountId) {
      throw new ActionError("Creator does not have a Stripe account");
    }

    // Create the transfer
    const transfer = await createStripeTransfer({
      amountCents: creatorAmountCents,
      stripeAccountId: invoice.creator.stripeAccountId,
      invoiceId: invoice.id,
    });

    // Update our mapping
    await updateInvoiceTransfer(invoice.id, transfer.id);

    logger.info(
      {
        invoiceId: invoice.id,
        transferId: transfer.id,
        totalAmountCents,
        platformFeeCents,
        creatorAmountCents,
      },
      "Payout released to creator",
    );

    return {
      transferId: transfer.id,
      creatorAmount: creatorAmountCents,
      platformFee: platformFeeCents,
    };
  });

export const adminBulkReleasePayoutsAction = adminActionClient
  .inputSchema(bulkReleasePayoutsSchema)
  .action(async ({ parsedInput }) => {
    const { invoiceIds } = parsedInput;

    const results = await Promise.allSettled(
      invoiceIds.map(async (invoiceId) => {
        const invoice = await getInvoiceById(invoiceId);
        if (!invoice) {
          throw new Error("Invoice not found");
        }

        const enriched = await enrichInvoice(invoice);

        if (enriched.status !== "paid") {
          throw new Error(
            `Invoice is not paid (status: ${enriched.status})`,
          );
        }

        if (invoice.stripeTransferId) {
          throw new Error("Payout already released");
        }

        if (!invoice.creator.stripeAccountId) {
          throw new Error("Creator does not have a Stripe account");
        }

        const platformFeeCents = Math.round(
          enriched.amountPaid * (invoice.platformFeeRate / 100),
        );
        const creatorAmountCents = enriched.amountPaid - platformFeeCents;

        const transfer = await createStripeTransfer({
          amountCents: creatorAmountCents,
          stripeAccountId: invoice.creator.stripeAccountId,
          invoiceId: invoice.id,
        });

        await updateInvoiceTransfer(invoice.id, transfer.id);

        logger.info(
          {
            invoiceId: invoice.id,
            transferId: transfer.id,
            creatorAmountCents,
            platformFeeCents,
          },
          "Bulk payout released to creator",
        );

        return invoice.id;
      }),
    );

    const succeeded: string[] = [];
    const failed: { id: string; reason: string }[] = [];

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result && result.status === "fulfilled") {
        succeeded.push(result.value);
      } else if (result && result.status === "rejected") {
        failed.push({
          id: invoiceIds[i] ?? "unknown",
          reason: result.reason instanceof Error
            ? result.reason.message
            : "Unknown error",
        });
      }
    }

    return { succeeded, failed };
  });

export const adminExportPayoutsCsvAction = adminActionClient.action(
  async () => {
    const invoices = await getAllInvoices();
    const enriched = await enrichInvoices(invoices);

    const headers = [
      "Invoice ID",
      "Brand",
      "Creator",
      "Campaign",
      "Amount",
      "Platform Fee",
      "Creator Amount",
      "Status",
      "Payout Status",
      "Paid Date",
    ];

    const rows = enriched.map((inv) => {
      const platformFee = Math.round(
        inv.amountPaid * (inv.platformFeeRate / 100),
      );
      const creatorAmount = inv.amountPaid - platformFee;
      const payoutStatus = inv.stripeTransferId
        ? "Released"
        : inv.status === "paid"
          ? "Pending"
          : "Waiting";

      return [
        inv.id,
        inv.brand.name,
        inv.creator.name,
        inv.campaign?.name ?? "",
        (inv.amountPaid / 100).toFixed(2),
        (platformFee / 100).toFixed(2),
        (creatorAmount / 100).toFixed(2),
        inv.status,
        payoutStatus,
        inv.paidAt ? inv.paidAt.toISOString() : "",
      ];
    });

    const csvLines = [
      headers.join(","),
      ...rows.map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
      ),
    ];

    return { csv: csvLines.join("\n") };
  },
);
