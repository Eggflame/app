import { describe, expect, it } from "vitest";
import {
  SETTLE_SECONDS,
  type SmokeClock,
  smokeWebhooksPhase,
  WINDOW_SECONDS,
} from "@/scripts/webhook-delivery";
import { STRIPE_ROUTES } from "../../fakes";
import { seedEvent } from "../../fakes/stripe";
import { fake } from "../stripe";

const DEPLOYED = 1_900_000_000;
const ENV = { STRIPE_API_KEY: "rk_test_smoke", STRIPE_KEY_MODE: "test" };

const store = () => fake.services.stripe.store;

function clockFrom(start: number): SmokeClock & { slept: number } {
  let now = start;
  return {
    slept: 0,
    now: () => now,
    async sleep(seconds) {
      this.slept += seconds;
      now += seconds;
    },
  };
}

function refuseForbiddenReads() {
  fake.services.failNext(STRIPE_ROUTES.getBalance, { status: 403 });
  fake.services.failNext(STRIPE_ROUTES.listWebhookEndpoints, { status: 403 });
}

const eventLists = () => fake.services.requests(STRIPE_ROUTES.listEvents);

describe("the webhook delivery smoke check", () => {
  it("A healthy deploy passes the check.", async () => {
    refuseForbiddenReads();
    seedEvent(store(), { type: "invoice.paid", created: DEPLOYED + 60 });
    seedEvent(store(), {
      type: "transfer.created",
      created: DEPLOYED + WINDOW_SECONDS,
    });
    const clock = clockFrom(DEPLOYED);

    await expect(smokeWebhooksPhase(ENV, clock)).resolves.toBeUndefined();

    expect(clock.slept).toBe(WINDOW_SECONDS + SETTLE_SECONDS);
    expect(eventLists().map(({ input }) => input.created)).toEqual([
      { gte: String(DEPLOYED), lte: String(DEPLOYED + WINDOW_SECONDS) },
    ]);
  });

  it("A failed delivery marks the run red.", async () => {
    refuseForbiddenReads();
    seedEvent(store(), { type: "invoice.paid", created: DEPLOYED + 60 });
    seedEvent(store(), {
      type: "invoice.payment_failed",
      created: DEPLOYED + 120,
      pending_webhooks: 1,
    });

    await expect(smokeWebhooksPhase(ENV, clockFrom(DEPLOYED))).rejects.toThrow(
      "1 of 2 Stripe events since the deploy still have pending webhook deliveries.",
    );
  });

  it("does not judge an event from before the deploy, or one that has not had time to arrive", async () => {
    refuseForbiddenReads();
    seedEvent(store(), {
      type: "invoice.paid",
      created: DEPLOYED - 1,
      pending_webhooks: 1,
    });
    seedEvent(store(), {
      type: "invoice.paid",
      created: DEPLOYED + WINDOW_SECONDS + 1,
      pending_webhooks: 1,
    });

    await expect(
      smokeWebhooksPhase(ENV, clockFrom(DEPLOYED)),
    ).resolves.toBeUndefined();
  });

  it.each([
    ["the balance", STRIPE_ROUTES.listWebhookEndpoints],
    ["webhook endpoints", STRIPE_ROUTES.getBalance],
  ])(
    "The key can only read events: a key that can read %s fails before the wait.",
    async (what, refused) => {
      fake.services.failNext(refused, { status: 403 });
      const clock = clockFrom(DEPLOYED);

      await expect(smokeWebhooksPhase(ENV, clock)).rejects.toThrow(
        `The Stripe key can read ${what}. The smoke check takes a restricted key with only Events: Read.`,
      );

      expect(clock.slept).toBe(0);
      expect(eventLists()).toEqual([]);
    },
  );

  it.each([
    ["test", "rk_live_key"],
    ["live", "rk_test_key"],
    ["live", "sk_live_key"],
  ])(
    "in mode %s refuses the key %s before it calls Stripe",
    async (mode, key) => {
      await expect(
        smokeWebhooksPhase(
          { STRIPE_API_KEY: key, STRIPE_KEY_MODE: mode },
          clockFrom(DEPLOYED),
        ),
      ).rejects.toThrow(/STRIPE_KEY_MODE/);

      expect(fake.services.requests()).toEqual([]);
    },
  );
});
