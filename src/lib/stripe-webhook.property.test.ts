import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger");

import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import { handleStripeV2Webhook } from "./stripe-v2-webhook";
import { handleStripeWebhook } from "./stripe-webhook";

const ENV_VAR = "STRIPE_FUZZ_WEBHOOK_SECRET";
const SECRET = "whsec_fuzz";
const HANDLED = "invoice.paid";
const RUNS = { numRuns: 150 };

const handler = vi.fn();

const DISPATCHERS = [
  ["v1", handleStripeWebhook],
  ["v2", handleStripeV2Webhook],
] as const;

type Dispatch = (typeof DISPATCHERS)[number][1];

function deliver(dispatch: Dispatch, body: string, signature: string | null) {
  const headers = new Headers();
  if (signature !== null) headers.set("stripe-signature", signature);
  return dispatch(
    new Request("https://example.com/webhook", {
      method: "POST",
      headers,
      body,
    }),
    { secretEnvVar: ENV_VAR, handlers: { [HANDLED]: handler } },
  );
}

const now = () => Math.floor(Date.now() / 1000);

const sign = (payload: string, secret = SECRET, timestamp = now()) =>
  stripe.webhooks.generateTestHeaderString({ payload, secret, timestamp });

const eventType = fc.oneof(
  fc.constant(HANDLED),
  fc.string({ unit: "grapheme", maxLength: 30 }),
);

const eventBody = fc
  .record(
    {
      id: fc.string({ maxLength: 12 }),
      object: fc.constantFrom("event", "v2.core.event"),
      type: eventType,
      data: fc.jsonValue({ maxDepth: 2 }),
      context: fc.jsonValue({ maxDepth: 1 }),
      related_object: fc.jsonValue({ maxDepth: 2 }),
    },
    { requiredKeys: ["type"] },
  )
  .map((event) => JSON.stringify(event));

function stripeCouldSend(body: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return true;
  }
  if (parsed === null) return false;
  const { type } = parsed as { type?: unknown };
  if (type === undefined) return true;
  if (typeof type === "string") return !(type in {});
  return typeof type !== "object" || type === null;
}

const anyBody = fc.oneof(
  eventBody,
  fc.jsonValue().map((value) => JSON.stringify(value)),
  fc.string({ unit: "binary", maxLength: 60 }),
);

const headerText = fc
  .string({ maxLength: 80 })
  .map((value) => value.replace(/[^\x20-\x7e]/g, ""));

type Forgery = (body: string) => string | null;

const forgery: fc.Arbitrary<Forgery> = fc.oneof(
  fc.constant<Forgery>(() => null),
  headerText.map<Forgery>((text) => () => text),
  fc
    .stringMatching(/^[0-9a-f]{64}$/)
    .map<Forgery>((hex) => () => `t=${now()},v1=${hex}`),
  fc
    .string({ maxLength: 20 })
    .map<Forgery>((secret) => (body) => sign(body, `whsec_${secret}x`)),
  fc
    .string({ minLength: 1, maxLength: 20 })
    .map<Forgery>((suffix) => (body) => sign(`${body}${suffix}`)),
  fc
    .integer({ min: 600, max: 10_000_000 })
    .map<Forgery>((age) => (body) => sign(body, SECRET, now() - age)),
  fc.nat({ max: 63 }).map<Forgery>((at) => (body) => {
    const [timestamp, digest] = sign(body).split(",v1=");
    const flipped = digest[at] === "0" ? "1" : "0";
    return `${timestamp},v1=${digest.slice(0, at)}${flipped}${digest.slice(at + 1)}`;
  }),
  fc.constant<Forgery>((body) => sign(body).replace(",v1=", ",v0=")),
);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv(ENV_VAR, SECRET);
});

describe.each(DISPATCHERS)("%s webhook dispatcher", (_name, dispatch) => {
  it("answers 400 and calls no handler for a missing or wrong signature", async () => {
    await fc.assert(
      fc.asyncProperty(anyBody, forgery, async (body, forge) => {
        handler.mockClear();
        const response = await deliver(dispatch, body, forge(body));

        expect(response.status).toBe(400);
        expect(handler).not.toHaveBeenCalled();
      }),
      RUNS,
    );
  });

  it("resolves to an answer for a validly signed body, also when the handler throws", async () => {
    await fc.assert(
      fc.asyncProperty(
        anyBody.filter(stripeCouldSend),
        fc.boolean(),
        async (body, handlerFails) => {
          handler.mockReset();
          if (handlerFails) handler.mockRejectedValue(new Error("boom"));
          const response = await deliver(dispatch, body, sign(body));

          expect([200, 400, 500]).toContain(response.status);
          if (response.status === 500) expect(handler).toHaveBeenCalled();
        },
      ),
      RUNS,
    );
  });

  it("answers 500 exactly when the handler of a validly signed event throws", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ maxLength: 12 }),
        fc.jsonValue({ maxDepth: 2 }),
        fc.boolean(),
        async (id, data, handlerFails) => {
          handler.mockReset();
          if (handlerFails) handler.mockRejectedValue(new Error("boom"));
          const body = JSON.stringify({
            id,
            object:
              dispatch === handleStripeWebhook ? "event" : "v2.core.event",
            type: HANDLED,
            data,
          });
          const response = await deliver(dispatch, body, sign(body));

          expect(handler).toHaveBeenCalledOnce();
          expect(response.status).toBe(handlerFails ? 500 : 200);
        },
      ),
      RUNS,
    );
  });

  it("acknowledges a validly signed event of a type it does not handle", async () => {
    await fc.assert(
      fc.asyncProperty(
        eventType.filter((type) => type !== HANDLED && !(type in {})),
        async (type) => {
          const body = JSON.stringify({
            id: "evt_1",
            object:
              dispatch === handleStripeWebhook ? "event" : "v2.core.event",
            type,
          });
          const response = await deliver(dispatch, body, sign(body));

          expect(response.status).toBe(200);
          expect(handler).not.toHaveBeenCalled();
        },
      ),
      RUNS,
    );
  });
});

describe("signed bodies that break the dispatcher", () => {
  it.fails('v1 throws for the signed body "null" (#857)', async () => {
    const response = await deliver(handleStripeWebhook, "null", sign("null"));

    expect([200, 400, 500]).toContain(response.status);
  });

  it.fails(`v1 throws for the signed body '{"type":{"toString":1}}' (#857)`, async () => {
    const body = '{"type":{"toString":1}}';
    const response = await deliver(handleStripeWebhook, body, sign(body));

    expect([200, 400, 500]).toContain(response.status);
  });

  const unhandled = DISPATCHERS.flatMap(([name, dispatch]) =>
    ["__proto__", "valueOf", "hasOwnProperty", "constructor"].map(
      (type) => [name, type, dispatch] as const,
    ),
  );

  it.fails.each(unhandled)(
    '%s does not treat the type "%s" as unhandled (#857)',
    async (_name, type, dispatch) => {
      const body = JSON.stringify({
        object: dispatch === handleStripeWebhook ? "event" : "v2.core.event",
        type,
      });
      const response = await deliver(dispatch, body, sign(body));

      expect(response.status).toBe(200);
      expect(logger.warn).toHaveBeenCalled();
    },
  );

  it.fails.each(DISPATCHERS)(
    '%s runs the handler for the array type ["invoice.paid"] (#857)',
    async (_name, dispatch) => {
      const body = JSON.stringify({
        object: dispatch === handleStripeWebhook ? "event" : "v2.core.event",
        type: [HANDLED],
      });
      await deliver(dispatch, body, sign(body));

      expect(handler).not.toHaveBeenCalled();
    },
  );
});
