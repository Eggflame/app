import { formatCurrency, formatDate } from "@/lib/format";

/**
 * Canonical Stripe invoice statuses we model. Anything else falls into
 * "unknown" — the projection still produces safe labels rather than
 * showing the raw status string.
 */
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
  /** True when `primary` is a money string — drives `font-mono tabular-nums` styling. */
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
 * One projection used by every Invoice-rendering surface — list, detail,
 * and the per-payout list (#115). Fixes #114: drafts no longer render as
 * `€0.00` (which reads as "the brand owes nothing"). Instead we surface
 * "Pending finalization" plus the expected total from the campaign.
 *
 * Stripe only populates `amount_due` / `amount_paid` after the invoice
 * is finalised (open) and paid respectively; before that the cached
 * fields are 0. The projection treats those as "not yet known" rather
 * than "is zero".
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
