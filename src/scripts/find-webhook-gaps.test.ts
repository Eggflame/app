import { describe, expect, it } from "vitest";
import { findWebhookGaps } from "@/scripts/find-webhook-gaps";

const path = "/api/stripe/webhook";
const url = `https://app.example.com${path}`;
const handled = ["invoice.paid", "transfer.reversed"];

const endpoint = (enabledEvents: string[], rest = {}) => ({
  url,
  status: "enabled",
  enabledEvents,
  eventsFrom: ["@self"],
  ...rest,
});

describe("findWebhookGaps", () => {
  it("reports the missing events of each endpoint on the path", () => {
    const other = `https://dev.example.com${path}`;

    expect(
      findWebhookGaps(path, handled, [
        endpoint(["invoice.paid"]),
        endpoint(handled, { url: other }),
        endpoint([], { url: `${url}/connect` }),
      ]),
    ).toEqual([
      { url, missing: ["transfer.reversed"] },
      { url: other, missing: [] },
    ]);
  });

  it("treats * as every event", () => {
    expect(findWebhookGaps(path, handled, [endpoint(["*"])])).toEqual([
      { url, missing: [] },
    ]);
  });

  it("reports every event when no enabled endpoint is on the path", () => {
    expect(
      findWebhookGaps(path, handled, [
        endpoint(handled, { status: "disabled" }),
      ]),
    ).toEqual([{ url: null, missing: handled }]);
  });

  it("reports every event when a destination does not listen to @self", () => {
    expect(
      findWebhookGaps(path, handled, [
        endpoint(handled, { eventsFrom: ["@accounts"] }),
      ]),
    ).toEqual([{ url, missing: handled }]);
  });
});
