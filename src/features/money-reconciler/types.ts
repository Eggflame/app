import type { Prisma } from "@/generated/prisma/client";

export const campaignSelect = {
  id: true,
  createdAt: true,
  invoices: {
    select: {
      stripeInvoiceId: true,
      stripeInvoiceStatus: true,
      stripeInvoiceAmountDue: true,
      stripeInvoiceAmountPaid: true,
      stripeInvoiceCurrency: true,
      amountRefunded: true,
      amountCredited: true,
    },
  },
  payouts: {
    select: {
      id: true,
      stripeTransferId: true,
      stripeTransferAmount: true,
      stripeTransferCurrency: true,
      transferAmountReversed: true,
      lineItem: {
        select: { creator: { select: { stripeAccountId: true } } },
      },
      selfBilledInvoice: {
        select: { stripeInvoiceId: true, stripeAccountId: true },
      },
    },
  },
} satisfies Prisma.CampaignSelect;

export type ReconcileCampaign = Prisma.CampaignGetPayload<{
  select: typeof campaignSelect;
}>;

export type StripeInvoiceState = {
  id: string;
  status: string | null;
  amountDue: number;
  amountPaid: number;
  currency: string;
  charges: { id: string; amount: number; amountRefunded: number }[];
  creditNotes: { id: string; total: number }[];
};

export type StripeTransferState = {
  id: string;
  amount: number;
  currency: string;
  destination: string | null;
  amountReversed: number;
  reversalIds: string[];
  payoutId: string | null;
  campaignId: string | null;
};

export type StripeSelfBilledState = {
  id: string;
  accountId: string;
  payoutId: string | null;
  status: string | null;
};

export type StripeState = {
  invoices: Record<string, StripeInvoiceState | null>;
  transfers: StripeTransferState[];
  selfBilledInvoices: StripeSelfBilledState[];
  missingSelfBilledIds: string[];
};

export const MISMATCH_KINDS = [
  "invoice_status",
  "invoice_amount",
  "refund_unrecorded",
  "credit_note_unrecorded",
  "transfer_missing_in_db",
  "transfer_missing_in_stripe",
  "transfer_amount",
  "transfer_reversed",
  "self_billed_missing",
] as const;

export type MismatchKind = (typeof MISMATCH_KINDS)[number];

export type Mismatch = {
  campaignId: string;
  kind: MismatchKind;
  entityId: string;
  db: unknown;
  stripe: unknown;
};
