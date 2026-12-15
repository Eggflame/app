import { asNumber, asRecord } from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { RouteHandlers } from "../service";
import { list, nowInSeconds, ok } from "./shared";
import type { StripeStore } from "./store";

/**
 * The account's own v1 events, as the smoke check after a deploy reads them.
 * The fake never creates an event on its own: a test seeds each one with the
 * count of webhook deliveries that have not succeeded yet.
 */

export interface EventRecord {
  id: string;
  type: string;
  created: number;
  pending_webhooks: number;
}

type EventSeed = Partial<Omit<EventRecord, "id">> & { type: string };

type EventRoutes = RouteHandlers<typeof STRIPE_ROUTES.listEvents>;

export function seedEvent(store: StripeStore, seed: EventSeed): string {
  const event: EventRecord = {
    id: store.nextId("evt"),
    created: nowInSeconds(),
    pending_webhooks: 0,
    ...seed,
  };
  store.events.set(event.id, event);
  return event.id;
}

function serializeEvent(event: EventRecord): Record<string, unknown> {
  return {
    id: event.id,
    object: "event",
    api_version: null,
    created: event.created,
    data: { object: {} },
    livemode: false,
    pending_webhooks: event.pending_webhooks,
    request: { id: null, idempotency_key: null },
    type: event.type,
  };
}

/** Newest first, filtered by `created[gte]` and `created[lte]`, as Stripe lists them. */
export function eventRoutes(store: StripeStore): EventRoutes {
  return {
    [STRIPE_ROUTES.listEvents]: (request) => {
      const created = asRecord(request.input.created);
      const from = asNumber(created.gte);
      const to = asNumber(created.lte);

      const matching = [...store.events.values()]
        .filter(
          (event) =>
            (from === undefined || event.created >= from) &&
            (to === undefined || event.created <= to),
        )
        .sort((a, b) => b.created - a.created)
        .map(serializeEvent);

      return ok(list(matching, "/v1/events"));
    },
  };
}
