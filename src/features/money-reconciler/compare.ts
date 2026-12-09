import { asCents, sumCents } from "@/lib/money";
import type {
  Mismatch,
  ReconcileCampaign,
  StripeState,
  StripeTransferState,
} from "./types";

export function compareCampaign(
  campaign: ReconcileCampaign,
  state: StripeState,
): Mismatch[] {
  const mismatches: Mismatch[] = [];
  const add = (
    kind: Mismatch["kind"],
    entityId: string,
    db: unknown,
    stripe: unknown,
  ) => mismatches.push({ campaignId: campaign.id, kind, entityId, db, stripe });

  for (const invoice of campaign.invoices) {
    const id = invoice.stripeInvoiceId;
    const remote = state.invoices[id];
    if (!remote) {
      add("invoice_status", id, invoice.stripeInvoiceStatus, null);
      continue;
    }
    if (invoice.stripeInvoiceStatus !== remote.status) {
      add("invoice_status", id, invoice.stripeInvoiceStatus, remote.status);
    }
    const dueDiffers =
      invoice.stripeInvoiceAmountDue !== null &&
      invoice.stripeInvoiceAmountDue !== remote.amountDue;
    const paidDiffers =
      invoice.stripeInvoiceAmountPaid !== null &&
      invoice.stripeInvoiceAmountPaid !== remote.amountPaid;
    if (dueDiffers || paidDiffers) {
      add(
        "invoice_amount",
        id,
        {
          amountDue: invoice.stripeInvoiceAmountDue,
          amountPaid: invoice.stripeInvoiceAmountPaid,
          currency: invoice.stripeInvoiceCurrency,
        },
        {
          amountDue: remote.amountDue,
          amountPaid: remote.amountPaid,
          currency: remote.currency,
        },
      );
    }
    const recordedRefunded = asCents(invoice.amountRefunded) ?? sumCents();
    const remoteRefunded = sumCents(
      ...remote.charges.map((charge) => charge.amountRefunded),
    );
    if (recordedRefunded !== remoteRefunded) {
      add(
        "refund_unrecorded",
        id,
        { amountRefunded: recordedRefunded },
        { amountRefunded: remoteRefunded },
      );
    }
    const recordedCredited = asCents(invoice.amountCredited) ?? sumCents();
    const remoteCredited = sumCents(
      ...remote.creditNotes.map((note) => note.total),
    );
    if (recordedCredited !== remoteCredited) {
      add(
        "credit_note_unrecorded",
        id,
        { amountCredited: recordedCredited },
        {
          amountCredited: remoteCredited,
          creditNoteIds: remote.creditNotes.map((note) => note.id),
        },
      );
    }
  }

  const payoutIds = new Set(campaign.payouts.map((payout) => payout.id));
  const knownTransferIds = new Set(
    campaign.payouts.flatMap((payout) =>
      payout.stripeTransferId ? [payout.stripeTransferId] : [],
    ),
  );
  const transfersById = new Map<string, StripeTransferState>(
    state.transfers.map((transfer) => [transfer.id, transfer]),
  );

  for (const transfer of state.transfers) {
    const belongs =
      transfer.campaignId === campaign.id ||
      (transfer.payoutId !== null && payoutIds.has(transfer.payoutId));
    if (belongs && !knownTransferIds.has(transfer.id)) {
      add("transfer_missing_in_db", transfer.id, null, {
        payoutId: transfer.payoutId,
        amount: transfer.amount,
        currency: transfer.currency,
      });
    }
  }

  for (const payout of campaign.payouts) {
    const transferId = payout.stripeTransferId;
    if (!transferId) continue;
    const transfer = transfersById.get(transferId);
    if (!transfer) {
      add(
        "transfer_missing_in_stripe",
        transferId,
        { payoutId: payout.id, amount: payout.stripeTransferAmount },
        null,
      );
    } else {
      if (
        payout.stripeTransferAmount !== null &&
        payout.stripeTransferAmount !== transfer.amount
      ) {
        add(
          "transfer_amount",
          transferId,
          {
            payoutId: payout.id,
            amount: payout.stripeTransferAmount,
            currency: payout.stripeTransferCurrency,
          },
          { amount: transfer.amount, currency: transfer.currency },
        );
      }
      const recordedReversed =
        asCents(payout.transferAmountReversed) ?? sumCents();
      if (transfer.amountReversed !== recordedReversed) {
        add(
          "transfer_reversed",
          transferId,
          { payoutId: payout.id, amountReversed: recordedReversed },
          {
            amountReversed: transfer.amountReversed,
            reversalIds: transfer.reversalIds,
          },
        );
      }
    }

    const recorded = payout.selfBilledInvoice;
    const remote = state.selfBilledInvoices.find(
      (invoice) =>
        invoice.payoutId === payout.id ||
        invoice.id === recorded?.stripeInvoiceId,
    );
    const recordedMissing =
      recorded !== null &&
      state.missingSelfBilledIds.includes(recorded.stripeInvoiceId);
    if (!recorded && !remote) {
      add("self_billed_missing", payout.id, null, null);
    } else if (!recorded && remote) {
      add("self_billed_missing", payout.id, null, { invoiceId: remote.id });
    } else if (recorded && (recordedMissing || !remote)) {
      add(
        "self_billed_missing",
        payout.id,
        { invoiceId: recorded.stripeInvoiceId },
        null,
      );
    }
  }

  return mismatches;
}
