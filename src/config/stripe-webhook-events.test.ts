import { describe, expect, it, vi } from "vitest";
import { POST as connectPost } from "@/app/api/stripe/webhook/connect/route";
import { POST as platformPost } from "@/app/api/stripe/webhook/route";
import { handleStripeV2Webhook } from "@/lib/stripe-v2-webhook";
import { handleStripeWebhook } from "@/lib/stripe-webhook";
import {
  CONNECT_WEBHOOK_EVENTS,
  PLATFORM_WEBHOOK_EVENTS,
} from "./stripe-webhook-events";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/lib/stripe-webhook", () => ({ handleStripeWebhook: vi.fn() }));
vi.mock("@/lib/stripe-v2-webhook", () => ({ handleStripeV2Webhook: vi.fn() }));

const request = new Request("https://example.com", { method: "POST" });

describe("A test fails when a handler handles an event that is not in the declared list.", () => {
  it("lists exactly the events the platform route handles", async () => {
    await platformPost(request);

    const [, { handlers }] = vi.mocked(handleStripeWebhook).mock.calls[0];
    expect(Object.keys(handlers).sort()).toEqual(
      [...PLATFORM_WEBHOOK_EVENTS].sort(),
    );
  });

  it("lists exactly the events the Connect route handles", async () => {
    await connectPost(request);

    const [, { handlers }] = vi.mocked(handleStripeV2Webhook).mock.calls[0];
    expect(Object.keys(handlers).sort()).toEqual(
      [...CONNECT_WEBHOOK_EVENTS].sort(),
    );
  });
});
