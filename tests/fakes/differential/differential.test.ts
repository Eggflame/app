import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { STRIPE_API_VERSION } from "@/config/stripe-api-version";
import { type FakeServices, startFakeServices } from "../fake-services";
import { assertScrubbed, diffResults, normalize } from "./compare";
import { fakeBackend } from "./fake-backend";
import { recordedResults } from "./recorded";
import { SCENARIOS } from "./scenarios";

let services: FakeServices;

beforeAll(async () => {
  services = await startFakeServices(0);
});

afterAll(async () => {
  await services.stop();
});

beforeEach(() => {
  services.reset();
});

const recorded = recordedResults();

describe("the fake Stripe against the recorded Stripe results", () => {
  it("has a recorded result for every scenario, on the pinned API version", () => {
    expect(recorded.apiVersion).toBe(STRIPE_API_VERSION);
    assertScrubbed(recorded.results);
    expect(Object.keys(recorded.results).sort()).toEqual(
      SCENARIOS.map((scenario) => scenario.name).sort(),
    );
  });

  it.each(SCENARIOS)("$name", async (scenario) => {
    const result = normalize(await scenario.run(fakeBackend(services)));

    expect(
      diffResults(
        { [scenario.name]: recorded.results[scenario.name] },
        { [scenario.name]: result },
        { expected: "Stripe", actual: "the fake" },
      ),
    ).toEqual([]);
  });
});
