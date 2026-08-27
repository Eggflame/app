import { logger } from "@/lib/logger";
import { getInvoiceByStripeId, updateInvoiceStripeFields } from "./db";
import { extractStripeInvoiceFields, getStripeInvoice } from "./stripe";

/**
 * Stripe is the source of truth for a brand invoice: this re-fetches the
 * current object (never trusts the event payload, which is a snapshot at
 * emit time) and writes it onto the matching row. Safe under out-of-order or
 * replayed delivery, since every call converges on whatever Stripe currently
 * says regardless of which event triggered it.
 *
 * Used by the platform webhook, the admin invoice actions (to guard on fresh
 * state before mutating), and the invoice detail page (to correct a stale row
 * without waiting on a webhook).
 */
export async function syncInvoiceFromStripe(stripeInvoiceId: string) {
  const invoice = await getInvoiceByStripeId(stripeInvoiceId);
  if (!invoice) {
    logger.warn(
      { stripeInvoiceId },
      "Received Stripe invoice webhook for unknown invoice",
    );
    return null;
  }

  const fresh = await getStripeInvoice(stripeInvoiceId);
  return await updateInvoiceStripeFields(
    invoice.id,
    extractStripeInvoiceFields(fresh),
  );
}

/**
 * Same sync, but swallows any failure instead of throwing. The detail page's
 * refresh-on-load is a best-effort backstop, not a load-bearing step: a
 * Stripe hiccup there should render the stored row, not break the page. The
 * row still gets corrected on the next webhook, action, or page load.
 */
export async function syncInvoiceFromStripeQuietly(stripeInvoiceId: string) {
  try {
    return await syncInvoiceFromStripe(stripeInvoiceId);
  } catch (error) {
    logger.warn(
      { error, stripeInvoiceId },
      "Failed to refresh invoice from Stripe on page load; showing stored row",
    );
    return null;
  }
}
