import type Stripe from "stripe";
import type { CONNECT_WEBHOOK_EVENTS } from "@/config/stripe-webhook-events";
import { handleAccountUpdated } from "@/features/creators/webhooks";
import {
  handleStripeV2Webhook,
  type StripeV2WebhookHandler,
} from "@/lib/stripe-v2-webhook";

/**
 * Connect webhook for creator accounts. Uses its own signing secret
 * (`STRIPE_CONNECT_WEBHOOK_SECRET`), distinct from the platform-account webhook.
 *
 * Creator accounts are v2 (`stripe.v2.core.accounts.*`), so this endpoint is a
 * **v2 event destination** verified with `parseEventNotification` — not the v1
 * `account.updated`/`capability.updated`/`person.updated` events it previously
 * consumed. Those v1 events only reliably fired during the onboarding
 * *submission* burst (capabilities still `pending`); the asynchronous
 * `pending -> active` capability flip is emitted **only** as a v2
 * `capability_status_updated` thin event, so under the v1 wiring
 * `Creator.stripeVerified` stayed stale once Stripe finished verification.
 *
 * Every handled type carries the account as `related_object`, and all route to
 * `handleAccountUpdated`, which refetches the full account and recomputes
 * verification + denormalized identity/currency. `requirements.updated` is
 * included so a re-collection of requirements (which should flip the creator
 * back to unverified) also re-derives.
 *
 * The Stripe event destination should be subscribed to these types; the
 * shared handler acknowledges (200) any other verified type without processing
 * — including the always-sent `v2.core.event_destination.ping` — so Stripe
 * doesn't retry deliveries it can't act on.
 */
const resyncAccount = async (
  notification: Stripe.V2.Core.EventNotification,
) => {
  const related =
    "related_object" in notification ? notification.related_object : null;
  const accountId =
    related && "id" in related && typeof related.id === "string"
      ? related.id
      : null;
  if (!accountId) {
    throw new Error(
      `v2 account event ${notification.type} missing related_object.id`,
    );
  }
  await handleAccountUpdated(accountId);
};

export async function POST(req: Request) {
  return handleStripeV2Webhook(req, {
    secretEnvVar: "STRIPE_CONNECT_WEBHOOK_SECRET",
    handlers: {
      "v2.core.account.updated": resyncAccount,
      "v2.core.account[configuration.merchant].capability_status_updated":
        resyncAccount,
      "v2.core.account[configuration.recipient].capability_status_updated":
        resyncAccount,
      "v2.core.account[requirements].updated": resyncAccount,
      "v2.core.account[identity].updated": resyncAccount,
      "v2.core.account[defaults].updated": resyncAccount,
    } satisfies Record<
      (typeof CONNECT_WEBHOOK_EVENTS)[number],
      StripeV2WebhookHandler
    >,
  });
}
