import type Stripe from "stripe";
import type { PLATFORM_WEBHOOK_EVENTS } from "@/config/stripe-webhook-events";
import {
  handleBrandCustomerTaxIdChanged,
  handleBrandCustomerUpdated,
} from "@/features/brands/webhooks";
import {
  handleChargeRefunded,
  handleCreditNoteChanged,
} from "@/features/invoices/adjustments";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import {
  handleInvoiceDeleted,
  handleInvoicePaid,
  handleInvoiceSent,
  handleInvoiceVoided,
} from "@/features/invoices/webhooks";
import {
  handleBalanceAvailable,
  handleTransferReversed,
  handleTransferUpdate,
} from "@/features/payouts/webhooks";
import {
  handleStripeWebhook,
  type StripeWebhookHandler,
} from "@/lib/stripe-webhook";

/**
 * Platform-account Stripe webhook.
 *
 * Creator account events (v2 account/capability/requirements/identity/defaults)
 * are handled by the separate Connect webhook at /api/stripe/webhook/connect.
 */
export async function POST(req: Request) {
  const syncInvoice = async (event: Stripe.Event) => {
    await syncInvoiceFromStripe((event.data.object as Stripe.Invoice).id);
  };

  return handleStripeWebhook(req, {
    secretEnvVar: "STRIPE_PLATFORM_WEBHOOK_SECRET",
    handlers: {
      "invoice.finalized": syncInvoice,
      "invoice.sent": (event) =>
        handleInvoiceSent((event.data.object as Stripe.Invoice).id),
      "invoice.voided": (event) =>
        handleInvoiceVoided((event.data.object as Stripe.Invoice).id),
      "invoice.marked_uncollectible": syncInvoice,
      "invoice.updated": syncInvoice,
      "invoice.paid": (event) =>
        handleInvoicePaid((event.data.object as Stripe.Invoice).id),
      "invoice.deleted": (event) =>
        handleInvoiceDeleted((event.data.object as Stripe.Invoice).id),
      "balance.available": () => handleBalanceAvailable(),
      "transfer.created": (event) =>
        handleTransferUpdate(event.data.object as Stripe.Transfer),
      "transfer.updated": (event) =>
        handleTransferUpdate(event.data.object as Stripe.Transfer),
      "charge.refunded": (event) =>
        handleChargeRefunded(event.data.object as Stripe.Charge),
      "credit_note.created": (event) =>
        handleCreditNoteChanged(event.data.object as Stripe.CreditNote),
      "credit_note.voided": (event) =>
        handleCreditNoteChanged(event.data.object as Stripe.CreditNote),
      "transfer.reversed": (event) =>
        handleTransferReversed((event.data.object as Stripe.Transfer).id),
      "customer.updated": (event) =>
        handleBrandCustomerUpdated(event.data.object as Stripe.Customer),
      "customer.tax_id.created": (event) =>
        handleBrandCustomerTaxIdChanged(event.data.object as Stripe.TaxId),
      "customer.tax_id.updated": (event) =>
        handleBrandCustomerTaxIdChanged(event.data.object as Stripe.TaxId),
      "customer.tax_id.deleted": (event) =>
        handleBrandCustomerTaxIdChanged(event.data.object as Stripe.TaxId),
    } satisfies Record<
      (typeof PLATFORM_WEBHOOK_EVENTS)[number],
      StripeWebhookHandler
    >,
  });
}
