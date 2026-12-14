import { asRecord, asString, asStringArray } from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { RouteHandlers } from "../service";
import {
  invalidRequest,
  list,
  nowInSeconds,
  nowIso,
  ok,
  withRecord,
} from "./shared";
import type { StripeStore } from "./store";

/**
 * Where Stripe sends events: v1 webhook endpoints and v2 event destinations.
 * Only list and update exist, the calls the webhook sync makes. Each record
 * keeps its signing secret, which the API never serializes after creation, so
 * a test can see that an update left it alone.
 */

export type WebhookStatus = "enabled" | "disabled";

export interface WebhookEndpointRecord {
  id: string;
  url: string;
  status: WebhookStatus;
  enabled_events: string[];
  /** Set on a Connect endpoint, which receives events from connected accounts. */
  application: string | null;
  secret: string;
  created: number;
}

export interface EventDestinationRecord {
  id: string;
  url: string;
  status: WebhookStatus;
  enabled_events: string[];
  event_payload: "thin" | "snapshot";
  events_from: string[];
  secret: string;
  created: string;
  updated: string;
}

export type WebhookEndpointSeed = Partial<
  Omit<WebhookEndpointRecord, "id" | "created" | "secret">
> & { url: string };

export type EventDestinationSeed = Partial<
  Omit<EventDestinationRecord, "id" | "created" | "updated" | "secret">
> & { url: string };

type WebhookRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.listWebhookEndpoints
  | typeof STRIPE_ROUTES.updateWebhookEndpoint
  | typeof STRIPE_ROUTES.listEventDestinations
  | typeof STRIPE_ROUTES.updateEventDestination
>;

export function seedWebhookEndpoint(
  store: StripeStore,
  seed: WebhookEndpointSeed,
): string {
  const endpoint: WebhookEndpointRecord = {
    id: store.nextId("we"),
    status: "enabled",
    enabled_events: [],
    application: null,
    ...seed,
    secret: store.nextId("whsec"),
    created: nowInSeconds(),
  };
  store.webhookEndpoints.set(endpoint.id, endpoint);
  return endpoint.id;
}

export function seedEventDestination(
  store: StripeStore,
  seed: EventDestinationSeed,
): string {
  const destination: EventDestinationRecord = {
    id: store.nextId("ed"),
    status: "enabled",
    enabled_events: [],
    event_payload: "thin",
    events_from: ["@self"],
    ...seed,
    secret: store.nextId("whsec"),
    created: nowIso(),
    updated: nowIso(),
  };
  store.eventDestinations.set(destination.id, destination);
  return destination.id;
}

function serializeWebhookEndpoint(
  endpoint: WebhookEndpointRecord,
): Record<string, unknown> {
  return {
    id: endpoint.id,
    object: "webhook_endpoint",
    api_version: null,
    application: endpoint.application,
    created: endpoint.created,
    description: null,
    enabled_events: endpoint.enabled_events,
    livemode: false,
    metadata: {},
    status: endpoint.status,
    url: endpoint.url,
  };
}

/** `webhook_endpoint.url` is redacted unless `include` asks for it. */
function serializeEventDestination(
  destination: EventDestinationRecord,
  include: string[],
): Record<string, unknown> {
  return {
    id: destination.id,
    object: "v2.core.event_destination",
    created: destination.created,
    description: "",
    enabled_events: destination.enabled_events,
    event_payload: destination.event_payload,
    events_from: destination.events_from,
    livemode: false,
    metadata: {},
    name: destination.id,
    status: destination.status,
    status_details: null,
    type: "webhook_endpoint",
    updated: destination.updated,
    webhook_endpoint: {
      signing_secret: null,
      url: include.includes("webhook_endpoint.url") ? destination.url : null,
    },
  };
}

export function webhookEndpointRoutes(store: StripeStore): WebhookRoutes {
  return {
    [STRIPE_ROUTES.listWebhookEndpoints]: () =>
      ok(
        list(
          [...store.webhookEndpoints.values()].map(serializeWebhookEndpoint),
          "/v1/webhook_endpoints",
        ),
      ),

    [STRIPE_ROUTES.updateWebhookEndpoint]: (request) =>
      withRecord(
        store.webhookEndpoints,
        request.params.id,
        "webhook endpoint",
        (endpoint) => {
          const { input } = request;
          if (input.enabled_events !== undefined) {
            const events = asStringArray(input.enabled_events);
            if (events.includes("*") && events.length > 1) {
              return invalidRequest(
                "`*` cannot be combined with other enabled_events.",
              );
            }
            endpoint.enabled_events = events;
          }
          const url = asString(input.url);
          if (url !== undefined) endpoint.url = url;
          const disabled = asString(input.disabled);
          if (disabled !== undefined) {
            endpoint.status = disabled === "true" ? "disabled" : "enabled";
          }
          return ok(serializeWebhookEndpoint(endpoint));
        },
      ),

    [STRIPE_ROUTES.listEventDestinations]: (request) =>
      ok({
        data: [...store.eventDestinations.values()].map((destination) =>
          serializeEventDestination(
            destination,
            asStringArray(request.input.include),
          ),
        ),
        next_page_url: null,
        previous_page_url: null,
      }),

    [STRIPE_ROUTES.updateEventDestination]: (request) =>
      withRecord(
        store.eventDestinations,
        request.params.id,
        "event destination",
        (destination) => {
          const body = asRecord(request.json);
          if (body.enabled_events !== undefined) {
            destination.enabled_events = asStringArray(body.enabled_events);
          }
          const url = asString(asRecord(body.webhook_endpoint).url);
          if (url !== undefined) destination.url = url;
          destination.updated = nowIso();
          return ok(
            serializeEventDestination(destination, asStringArray(body.include)),
          );
        },
      ),
  };
}
