import { formatCurrency, formatDate } from "@/lib/format";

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
  amountDueCents: number | null;
  amountPaidCents: number | null;
  currency: string;
  paidAt: Date | null;
  campaignTotalCents: number;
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
  const amountDue = input.amountDueCents ?? 0;
  const amountPaid = input.amountPaidCents ?? 0;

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
        primary: formatCurrency(amountDue, input.currency),
        secondary: "Awaiting payment",
        isMoneyPrimary: true,
      };
    case "paid":
      return {
        statusKey,
        primary: formatCurrency(amountPaid, input.currency),
        secondary: input.paidAt
          ? `Paid on ${formatDate(input.paidAt)}`
          : "Paid",
        isMoneyPrimary: true,
      };
    case "void":
      return {
        statusKey,
        primary: "Voided",
        secondary: `Was: ${formatCurrency(amountDue, input.currency)}`,
        isMoneyPrimary: false,
      };
    case "uncollectible":
      return {
        statusKey,
        primary: "Uncollectible",
        secondary: `Was: ${formatCurrency(amountDue, input.currency)}`,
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
  finalize: boolean;
  edit: boolean;
  voidInvoice: boolean;
  deleteInvoice: boolean;
};

/**
 * Per-action availability for the invoice detail footer (#199): an action
 * that's impossible in the invoice's current status is hidden from the
 * footer entirely rather than shown disabled. The footer's status caption
 * (`invoiceFooterStatus`) already explains the record's state, so a disabled
 * control repeating that reason is redundant, not helpful.
 */
export function invoiceActionAvailability(
  status: string,
): InvoiceActionAvailabilityMap {
  const isDraft = status === "draft";
  const canVoid = status === "open" || status === "uncollectible";

  return {
    finalize: isDraft,
    edit: isDraft,
    deleteInvoice: isDraft,
    voidInvoice: canVoid,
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

/** Sticky-footer status caption keyed off the invoice status. */
export function invoiceFooterStatus(status: string): string {
  if (status === "draft") return "Draft, not yet sent to the brand.";
  if (status === "open") return "Awaiting brand payment.";
  if (status === "uncollectible") return "Marked uncollectible.";
  if (status === "paid") return "Paid in full.";
  if (status === "void") return "Voided.";
  return "";
}
