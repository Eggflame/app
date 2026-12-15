import { describe, expect, it, vi } from "vitest";
import {
  type EventDelivery,
  undeliveredEvents,
} from "@/scripts/webhook-delivery";

vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

const event = (created: number, pendingWebhooks: number): EventDelivery => ({
  id: `evt_${created}_${pendingWebhooks}`,
  type: "invoice.paid",
  created,
  pendingWebhooks,
});

describe("undeliveredEvents", () => {
  it("keeps only the events in the window, bounds included, that still wait for a delivery", () => {
    const events = [
      event(99, 1),
      event(100, 1),
      event(150, 0),
      event(150, 2),
      event(200, 1),
      event(201, 1),
    ];

    expect(undeliveredEvents(events, { from: 100, to: 200 })).toEqual([
      event(100, 1),
      event(150, 2),
      event(200, 1),
    ]);
  });

  it("finds nothing when every event was delivered", () => {
    expect(undeliveredEvents([event(150, 0)], { from: 100, to: 200 })).toEqual(
      [],
    );
  });
});
