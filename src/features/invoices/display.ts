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

export type InvoiceActionAvailability = {
  available: boolean;
  reason: string | null;
};

export type InvoiceActionAvailabilityMap = {
  finalize: InvoiceActionAvailability;
  edit: InvoiceActionAvailability;
  voidInvoice: InvoiceActionAvailability;
  deleteInvoice: InvoiceActionAvailability;
};

const AVAILABLE: InvoiceActionAvailability = { available: true, reason: null };

function unavailable(reason: string): InvoiceActionAvailability {
  return { available: false, reason };
}

function finalizeReason(status: string): string {
  switch (status) {
    case "paid":
      return "Already finalized and paid.";
    case "open":
    case "uncollectible":
      return "Already finalized.";
    case "void":
      return "Invoice was voided.";
    default:
      return "Only draft invoices can be finalized.";
  }
}

function editReason(status: string): string {
  switch (status) {
    case "paid":
      return "Paid invoices can't be edited.";
    case "open":
    case "uncollectible":
      return "Finalized invoices can't be edited.";
    case "void":
      return "Voided invoices can't be edited.";
    default:
      return "Only draft invoices can be edited.";
  }
}

function deleteReason(status: string): string {
  switch (status) {
    case "paid":
      return "Paid invoices can't be deleted.";
    case "open":
    case "uncollectible":
      return "Finalized invoices can't be deleted. Void it instead.";
    case "void":
      return "Voided invoices can't be deleted.";
    default:
      return "Only draft invoices can be deleted.";
  }
}

function voidReason(status: string): string {
  switch (status) {
    case "draft":
      return "Finalize the invoice before voiding it.";
    case "paid":
      return "Paid invoices can't be voided.";
    case "void":
      return "This invoice has already been voided.";
    default:
      return "Only open or uncollectible invoices can be voided.";
  }
}

/**
 * Per-action availability for the invoice detail footer (#199): unavailable
 * actions render disabled with a tooltip reason instead of disappearing.
 */
export function invoiceActionAvailability(
  status: string,
): InvoiceActionAvailabilityMap {
  const isDraft = status === "draft";
  const canVoid = status === "open" || status === "uncollectible";

  return {
    finalize: isDraft ? AVAILABLE : unavailable(finalizeReason(status)),
    edit: isDraft ? AVAILABLE : unavailable(editReason(status)),
    deleteInvoice: isDraft ? AVAILABLE : unavailable(deleteReason(status)),
    voidInvoice: canVoid ? AVAILABLE : unavailable(voidReason(status)),
  };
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
