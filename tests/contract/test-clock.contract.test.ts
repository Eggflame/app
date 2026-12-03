import { describe, expect, it } from "vitest";
import { contractMetadata, stripe, track } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import { createDraftInvoice } from "./helpers/invoice";

const ADVANCE_SECONDS = 2 * 60 * 60;
const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 120_000;

async function waitUntilReady(clockId: string) {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  for (;;) {
    const clock = await stripe.testHelpers.testClocks.retrieve(clockId);
    if (clock.status === "ready") {
      return clock;
    }
    if (Date.now() > deadline) {
      throw new Error(`Test clock ${clockId} is still ${clock.status}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

describe("test clock and a one-off draft invoice", () => {
  it("records whether advancing the clock finalizes the draft", async () => {
    const clock = await stripe.testHelpers.testClocks.create({
      frozen_time: Math.floor(Date.now() / 1000),
      name: `contract ${contractMetadata.contract_run}`,
    });
    track("test-clock", clock.id, () =>
      stripe.testHelpers.testClocks.del(clock.id),
    );
    console.info(`test clock ${clock.id} frozen at ${clock.frozen_time}`);

    const customer = await createCustomer({ testClock: clock.id });
    const draft = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: 1000, description: "Contract item" }],
      autoAdvance: true,
    });
    console.info(
      `draft ${draft.id} status ${draft.status}, automatically_finalizes_at: ${draft.automatically_finalizes_at ?? null}`,
    );

    await stripe.testHelpers.testClocks.advance(clock.id, {
      frozen_time: clock.frozen_time + ADVANCE_SECONDS,
    });
    const ready = await waitUntilReady(clock.id);
    console.info(
      `test clock ${ready.id} ${ready.status} at ${ready.frozen_time}`,
    );

    const after = await stripe.invoices.retrieve(draft.id);
    console.info("test clock finalized one-off draft:", after.status);
    expect(after.status).toBe("open");
    console.info(
      `automatically_finalizes_at after advance: ${after.automatically_finalizes_at ?? null}`,
    );
  }, 180_000);
});
