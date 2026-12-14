import { setTimeout as sleep } from "node:timers/promises";
import Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import { assertStripeKeyMode } from "@/scripts/webhook-plan";

/** Stripe's first delivery of an event is immediate, and its first retry comes within minutes. */
export const SETTLE_SECONDS = 5 * 60;
/** How long after the deploy the check collects events. */
export const WINDOW_SECONDS = 5 * 60;

export interface SmokeClock {
  /** Seconds since the Unix epoch, as Stripe's `created`. */
  now(): number;
  sleep(seconds: number): Promise<void>;
}

const realClock: SmokeClock = {
  now: () => Math.floor(Date.now() / 1000),
  sleep: (seconds) => sleep(seconds * 1000),
};

export interface EventDelivery {
  id: string;
  type: string;
  created: number;
  pendingWebhooks: number;
}

/**
 * The events created in [from, to] that some webhook endpoint has not
 * acknowledged yet. Stripe keeps `pending_webhooks` above 0 while it still
 * retries and after it gave up.
 */
export function undeliveredEvents(
  events: readonly EventDelivery[],
  { from, to }: { from: number; to: number },
): EventDelivery[] {
  return events.filter(
    (event) =>
      event.created >= from && event.created <= to && event.pendingWebhooks > 0,
  );
}

const FORBIDDEN_READS: ReadonlyArray<[string, () => Promise<unknown>]> = [
  ["the balance", () => stripe.balance.retrieve()],
  ["transfers", () => stripe.transfers.list({ limit: 1 })],
];

/**
 * Stripe cannot say what a restricted key may do, so the check asks for money
 * the key must not read and requires Stripe to refuse it.
 */
export async function assertCannotReadMoney(): Promise<void> {
  for (const [what, read] of FORBIDDEN_READS) {
    const refused = await read().then(
      () => false,
      (error: unknown) => {
        if (error instanceof Stripe.errors.StripePermissionError) return true;
        throw error;
      },
    );
    if (!refused) {
      throw new Error(
        `The Stripe key can read ${what}. The smoke check takes the webhook sync's restricted key, which may read events and manage webhook endpoints, and nothing else.`,
      );
    }
  }
}

async function listEvents(from: number, to: number): Promise<EventDelivery[]> {
  const events: EventDelivery[] = [];
  for await (const event of stripe.events.list({
    created: { gte: from, lte: to },
    limit: 100,
  })) {
    events.push({
      id: event.id,
      type: event.type,
      created: event.created,
      pendingWebhooks: event.pending_webhooks,
    });
  }
  return events;
}

/**
 * The release job's `smoke-webhooks` phase, run after the app deploy. It
 * collects the account's own events for `WINDOW_SECONDS`, gives each one
 * `SETTLE_SECONDS` to arrive, and fails when one still has a pending
 * delivery. Events from before the start went to the revision that served
 * before, so they do not count.
 */
export async function smokeWebhooksPhase(
  env: Record<string, string | undefined> = process.env,
  clock: SmokeClock = realClock,
): Promise<void> {
  assertStripeKeyMode(env.STRIPE_API_KEY, env.STRIPE_KEY_MODE);
  await assertCannotReadMoney();

  const from = clock.now();
  await clock.sleep(WINDOW_SECONDS + SETTLE_SECONDS);
  const to = clock.now() - SETTLE_SECONDS;

  const events = await listEvents(from, to);
  const undelivered = undeliveredEvents(events, { from, to });
  for (const event of undelivered) {
    logger.error(
      event,
      "Stripe has not delivered this event to every endpoint",
    );
  }
  if (undelivered.length > 0) {
    throw new Error(
      `${undelivered.length} of ${events.length} Stripe events since the deploy still have pending webhook deliveries.`,
    );
  }
  if (events.length === 0) {
    logger.warn(
      { from, to },
      "No Stripe event arrived after the deploy, so the check proved nothing",
    );
    return;
  }
  logger.info(
    { from, to, events: events.length },
    "Stripe delivered every event since the deploy",
  );
}
