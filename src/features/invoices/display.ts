import { PLACEHOLDER_GLYPH } from "@/components/shared/placeholder";
import {
  invoiceIncludesVat,
  NL_VAT_INCLUSIVE_LABEL,
} from "@/features/campaigns/invoice-totals";
import { formatCurrency, formatDate } from "@/lib/format";
import { type Cents, sumCents } from "@/lib/money";

/** Canonical Stripe invoice statuses we model; anything else falls into "unknown". */
export type InvoiceStatusKey =
  | "draft"
  | "open"
  | "paid"
  | "void"
  | "uncollectible"
  | "unknown";

export type InvoiceDisplayInput = {
  status: string | null;
  amountDueCents: Cents | null;
  amountPaidCents: Cents | null;
  currency: string;
  paidAt: Date | null;
  campaignTotalCents: Cents;
  taxCents: Cents | null;
};

export type InvoiceDisplay = {
  /** Status normalised to one of `InvoiceStatusKey`. */
  statusKey: InvoiceStatusKey;
  /** Main label for the amount cell. Money string when known, else a state phrase. */
  primary: string;
  /** Short caption rendered under `primary`. Null when there's nothing useful to add. */
  secondary: string | null;
  /** True when `primary` is a money string. Drives `font-mono tabular-nums` styling. */
  isMoneyPrimary: boolean;
};

const KNOWN_STATUSES: ReadonlySet<InvoiceStatusKey> = new Set([
  "draft",
  "open",
  "paid",
  "void",
  "uncollectible",
]);

function normaliseStatus(status: string | null): InvoiceStatusKey {
  if (status && (KNOWN_STATUSES as Set<string>).has(status)) {
    return status as InvoiceStatusKey;
  }
  return "unknown";
}

/**
 * Single projection used by every Invoice-rendering surface.
 * Stripe only populates `amount_due` / `amount_paid` after finalize/payment, so
 * drafts surface "Pending finalization" + expected total instead of €0.00 (#114).
 */
export function projectInvoiceForDisplay(
  input: InvoiceDisplayInput,
): InvoiceDisplay {
  const statusKey = normaliseStatus(input.status);
  const amountDue = input.amountDueCents;
  const amountPaid = input.amountPaidCents ?? sumCents();
  const vatSuffix = invoiceIncludesVat({ stripeInvoiceTax: input.taxCents })
    ? ` (${NL_VAT_INCLUSIVE_LABEL})`
    : "";

  switch (statusKey) {
    case "draft":
      return {
        statusKey,
        primary: "Pending finalization",
        secondary: `Expected: ${formatCurrency(input.campaignTotalCents, input.currency)}`,
        isMoneyPrimary: false,
      };
    case "open":
      return {
        statusKey,
        primary:
          amountDue === null
            ? PLACEHOLDER_GLYPH
            : formatCurrency(amountDue, input.currency),
        secondary: `Awaiting payment${vatSuffix}`,
        isMoneyPrimary: amountDue !== null,
      };
    case "paid":
      return {
        statusKey,
        primary: formatCurrency(amountPaid, input.currency),
        secondary: `${input.paidAt ? `Paid on ${formatDate(input.paidAt)}` : "Paid"}${vatSuffix}`,
        isMoneyPrimary: true,
      };
    case "void":
      return {
        statusKey,
        primary: "Voided",
        secondary:
          amountDue === null
            ? null
            : `Was: ${formatCurrency(amountDue, input.currency)}`,
        isMoneyPrimary: false,
      };
    case "uncollectible":
      return {
        statusKey,
        primary: "Uncollectible",
        secondary:
          amountDue === null
            ? null
            : `Was: ${formatCurrency(amountDue, input.currency)}`,
        isMoneyPrimary: false,
      };
    default:
      return {
        statusKey: "unknown",
        primary: "—",
        secondary: null,
        isMoneyPrimary: false,
      };
  }
}

export type InvoiceActionAvailabilityMap = {
  voidInvoice: boolean;
};

/**
 * Per-action availability for the invoice detail header actions (#199, #274):
 * an action that's impossible in the invoice's current status is hidden
 * entirely rather than shown disabled.
 */
export function invoiceActionAvailability(
  status: string,
  hasReleasedPayout: boolean,
): InvoiceActionAvailabilityMap {
  return {
    voidInvoice:
      (status === "open" || status === "uncollectible") && !hasReleasedPayout,
  };
}

/** True when an open invoice's due date has passed. */
export function invoiceIsOverdue(
  status: string,
  dueDate: Date | null,
  now: Date = new Date(),
): boolean {
  return (
    status === "open" && dueDate !== null && dueDate.getTime() < now.getTime()
  );
}

export type InvoiceDatesLineInput = {
  status: string;
  createdAt: Date;
  dueDate: Date | null;
  paidAt: Date | null;
};

/**
 * The facts card's single dates line (#274), replacing separate Created,
 * Due and Paid rows with one sentence keyed off status.
 */
export function invoiceDatesLine(
  input: InvoiceDatesLineInput,
  locale?: string,
): string {
  const { status, createdAt, dueDate, paidAt } = input;

  if (dueDate && invoiceIsOverdue(status, dueDate)) {
    return `Overdue since ${formatDate(dueDate, { locale })}`;
  }

  switch (status) {
    case "draft":
      return "Not sent yet";
    case "open":
      return dueDate
        ? `Sent ${formatDate(createdAt, { locale })}, due ${formatDate(dueDate, { locale })}`
        : `Sent ${formatDate(createdAt, { locale })}`;
    case "paid":
      return paidAt ? `Paid ${formatDate(paidAt, { locale })}` : "Paid";
    case "void":
      return "Voided";
    case "uncollectible":
      return "Marked uncollectible";
    default:
      return "";
  }
}
