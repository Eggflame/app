import Stripe from "stripe";
import type {
  ReconcileCampaign,
  StripeInvoiceState,
  StripeSelfBilledState,
  StripeState,
  StripeTransferState,
} from "./types";

const PAGE_SIZE = 100;

type Page<T extends { id: string }> = { data: T[]; has_more: boolean };

async function drain<T extends { id: string }>(
  fetchPage: (startingAfter: string | undefined) => Promise<Page<T>>,
): Promise<T[]> {
  const items: T[] = [];
  let startingAfter: string | undefined;
  for (;;) {
    const page = await fetchPage(startingAfter);
    items.push(...page.data);
    const last = page.data.at(-1);
    if (!page.has_more || !last) return items;
    startingAfter = last.id;
  }
}

async function orNull<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "resource_missing"
    ) {
      return null;
    }
    throw error;
  }
}

async function readInvoice(
  stripe: Stripe,
  invoiceId: string,
): Promise<StripeInvoiceState | null> {
  const invoice = await orNull(stripe.invoices.retrieve(invoiceId));
  if (!invoice) return null;

  const payments = await drain((startingAfter) =>
    stripe.invoicePayments.list({
      invoice: invoiceId,
      limit: PAGE_SIZE,
      starting_after: startingAfter,
    }),
  );
  const intentIds = payments.flatMap((payment) => {
    const intent = payment.payment.payment_intent;
    if (!intent) return [];
    return [typeof intent === "string" ? intent : intent.id];
  });

  const charges: StripeInvoiceState["charges"] = [];
  const refunds: StripeInvoiceState["refunds"] = [];
  for (const intentId of intentIds) {
    const intentCharges = await drain((startingAfter) =>
      stripe.charges.list({
        payment_intent: intentId,
        limit: PAGE_SIZE,
        starting_after: startingAfter,
      }),
    );
    for (const charge of intentCharges) {
      charges.push({
        id: charge.id,
        amount: charge.amount,
        amountRefunded: charge.amount_refunded,
      });
    }
    const intentRefunds = await drain((startingAfter) =>
      stripe.refunds.list({
        payment_intent: intentId,
        limit: PAGE_SIZE,
        starting_after: startingAfter,
      }),
    );
    for (const refund of intentRefunds) {
      refunds.push({
        id: refund.id,
        amount: refund.amount,
        status: refund.status,
      });
    }
  }

  const notes = await drain((startingAfter) =>
    stripe.creditNotes.list({
      invoice: invoiceId,
      limit: PAGE_SIZE,
      starting_after: startingAfter,
    }),
  );

  return {
    id: invoice.id,
    status: invoice.status,
    amountDue: invoice.amount_due,
    amountPaid: invoice.amount_paid,
    currency: invoice.currency,
    charges,
    refunds,
    creditNotes: notes
      .filter((note) => note.status === "issued")
      .map((note) => ({ id: note.id, total: note.total })),
  };
}

async function toTransferState(
  stripe: Stripe,
  transfer: Stripe.Transfer,
): Promise<StripeTransferState> {
  const reversals =
    transfer.amount_reversed > 0
      ? await drain((startingAfter) =>
          stripe.transfers.listReversals(transfer.id, {
            limit: PAGE_SIZE,
            starting_after: startingAfter,
          }),
        )
      : [];
  const destination = transfer.destination;
  return {
    id: transfer.id,
    amount: transfer.amount,
    currency: transfer.currency,
    destination:
      typeof destination === "string" ? destination : (destination?.id ?? null),
    amountReversed: transfer.amount_reversed,
    reversalIds: reversals.map((reversal) => reversal.id),
    payoutId: transfer.metadata?.payout_id ?? null,
    campaignId: transfer.metadata?.campaign_id ?? null,
  };
}

export async function readStripeState(
  stripe: Stripe,
  campaign: ReconcileCampaign,
): Promise<StripeState> {
  const invoices: StripeState["invoices"] = {};
  for (const invoice of campaign.invoices) {
    invoices[invoice.stripeInvoiceId] = await readInvoice(
      stripe,
      invoice.stripeInvoiceId,
    );
  }

  const createdGte = Math.floor(campaign.createdAt.getTime() / 1000);
  const payoutIds = new Set(campaign.payouts.map((payout) => payout.id));
  const accountIds = [
    ...new Set(
      campaign.payouts.flatMap((payout) => {
        const id = payout.lineItem?.creator?.stripeAccountId;
        return id ? [id] : [];
      }),
    ),
  ];

  const transfers = new Map<string, StripeTransferState>();
  for (const payout of campaign.payouts) {
    const transferId = payout.stripeTransferId;
    if (!transferId) continue;
    const transfer = await orNull(stripe.transfers.retrieve(transferId));
    if (transfer) {
      transfers.set(transferId, await toTransferState(stripe, transfer));
    }
  }
  for (const accountId of accountIds) {
    const listed = await drain((startingAfter) =>
      stripe.transfers.list({
        destination: accountId,
        created: { gte: createdGte },
        limit: PAGE_SIZE,
        starting_after: startingAfter,
      }),
    );
    for (const transfer of listed) {
      if (transfers.has(transfer.id)) continue;
      const payoutId = transfer.metadata?.payout_id;
      const belongs =
        transfer.metadata?.campaign_id === campaign.id ||
        (payoutId !== undefined && payoutIds.has(payoutId));
      if (belongs) {
        transfers.set(transfer.id, await toTransferState(stripe, transfer));
      }
    }
  }

  const selfBilled = new Map<string, StripeSelfBilledState>();
  const missingSelfBilledIds: string[] = [];
  const toSelfBilled = (
    invoice: Stripe.Invoice,
    accountId: string,
  ): StripeSelfBilledState => ({
    id: invoice.id,
    accountId,
    payoutId: invoice.metadata?.payout_id ?? null,
    status: invoice.status,
  });
  for (const payout of campaign.payouts) {
    const recorded = payout.selfBilledInvoice;
    if (!recorded) continue;
    const invoice = await orNull(
      stripe.invoices.retrieve(recorded.stripeInvoiceId, undefined, {
        stripeAccount: recorded.stripeAccountId,
      }),
    );
    if (invoice) {
      selfBilled.set(
        invoice.id,
        toSelfBilled(invoice, recorded.stripeAccountId),
      );
    } else {
      missingSelfBilledIds.push(recorded.stripeInvoiceId);
    }
  }
  for (const accountId of accountIds) {
    const listed = await drain((startingAfter) =>
      stripe.invoices.list(
        {
          created: { gte: createdGte },
          limit: PAGE_SIZE,
          starting_after: startingAfter,
        },
        { stripeAccount: accountId },
      ),
    );
    for (const invoice of listed) {
      const payoutId = invoice.metadata?.payout_id;
      if (payoutId !== undefined && payoutIds.has(payoutId)) {
        selfBilled.set(invoice.id, toSelfBilled(invoice, accountId));
      }
    }
  }

  return {
    invoices,
    transfers: [...transfers.values()],
    selfBilledInvoices: [...selfBilled.values()],
    missingSelfBilledIds,
  };
}
