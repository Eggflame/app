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

const BUILT_IN_KEYS = Object.getOwnPropertyNames(Object.prototype);

const eventType = fc.oneof(
  fc.constant(HANDLED),
  fc.constantFrom(...BUILT_IN_KEYS),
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
      fc.asyncProperty(anyBody, fc.boolean(), async (body, handlerFails) => {
        handler.mockReset();
        if (handlerFails) handler.mockRejectedValue(new Error("boom"));
        const response = await deliver(dispatch, body, sign(body));

        expect([200, 400, 500]).toContain(response.status);
        if (response.status === 500) expect(handler).toHaveBeenCalled();
      }),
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

  it("acknowledges and warns for every validly signed event of a type it does not handle", async () => {
    await fc.assert(
      fc.asyncProperty(
        eventType.filter((type) => type !== HANDLED),
        async (type) => {
          handler.mockClear();
          vi.mocked(logger.warn).mockClear();
          const body = JSON.stringify({
            id: "evt_1",
            object:
              dispatch === handleStripeWebhook ? "event" : "v2.core.event",
            type,
          });
          const response = await deliver(dispatch, body, sign(body));

          expect(response.status).toBe(200);
          expect(handler).not.toHaveBeenCalled();
          expect(logger.warn).toHaveBeenCalled();
        },
      ),
      RUNS,
    );
  });
});

describe.each(DISPATCHERS)(
  "%s webhook dispatcher, signed bodies that are not usable events (#857)",
  (_name, dispatch) => {
    const object = dispatch === handleStripeWebhook ? "event" : "v2.core.event";

    const notAnObject = [
      "null",
      "1",
      '"invoice.paid"',
      "[]",
      JSON.stringify([{ object, type: HANDLED }]),
    ];

    if (dispatch === handleStripeWebhook) {
      it.each(notAnObject)(
        "acknowledges %s, warns and runs no handler",
        async (body) => {
          const response = await deliver(dispatch, body, sign(body));

          expect(response.status).toBe(200);
          expect(logger.warn).toHaveBeenCalled();
          expect(handler).not.toHaveBeenCalled();
        },
      );
    } else {
      it.each(notAnObject)(
        "lets the Stripe parser reject %s with 400 and runs no handler",
        async (body) => {
          const response = await deliver(dispatch, body, sign(body));

          expect(response.status).toBe(400);
          expect(handler).not.toHaveBeenCalled();
        },
      );
    }

    it.each([
      JSON.stringify({ object, type: { toString: 1 } }),
      JSON.stringify({ object, type: [HANDLED] }),
      JSON.stringify({ object, type: 1 }),
    ])("acknowledges %s, warns and runs no handler", async (body) => {
      const response = await deliver(dispatch, body, sign(body));

      expect(response.status).toBe(200);
      expect(logger.warn).toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });

    it.each([
      "__proto__",
      "valueOf",
      "hasOwnProperty",
      "constructor",
      "toString",
    ])('acknowledges the type "%s" as unhandled and warns', async (type) => {
      const body = JSON.stringify({ object, type });
      const response = await deliver(dispatch, body, sign(body));

      expect(response.status).toBe(200);
      expect(logger.warn).toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });
  },
);
