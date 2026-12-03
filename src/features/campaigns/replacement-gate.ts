const DEAD_INVOICE_STATUSES = ["void", "uncollectible"];

export type ReplacementInvoiceGate =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * A replacement brand invoice exists for one case: money already left for a
 * creator, so the campaign can neither return to draft nor be cancelled, and
 * the brand's only invoice is dead. Any live invoice (draft, open, paid)
 * means the brand is still billed, so a second one would double-bill.
 */
export function canIssueReplacementInvoice({
  status,
  archived,
  hasReleasedPayout,
  latestInvoiceStatus,
}: {
  status: string;
  archived: boolean;
  hasReleasedPayout: boolean;
  latestInvoiceStatus: string | null;
}): ReplacementInvoiceGate {
  if (status !== "active") {
    return {
      ok: false,
      reason: `Only an active campaign can get a replacement invoice. This one is ${status}.`,
    };
  }
  if (archived) {
    return {
      ok: false,
      reason: "Unarchive the campaign before issuing a replacement invoice.",
    };
  }
  if (!hasReleasedPayout) {
    return {
      ok: false,
      reason:
        "No payout was released yet. Void the invoice to return the campaign to draft instead.",
    };
  }
  if (
    !latestInvoiceStatus ||
    !DEAD_INVOICE_STATUSES.includes(latestInvoiceStatus)
  ) {
    return {
      ok: false,
      reason: latestInvoiceStatus
        ? `The current invoice is ${latestInvoiceStatus}. A replacement is only possible after it is void or uncollectible.`
        : "The campaign has no invoice to replace.",
    };
  }
  return { ok: true };
}
