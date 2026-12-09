import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  diffResults,
  normalize,
  type Results,
} from "../fakes/differential/compare";
import { fakeBackend } from "../fakes/differential/fake-backend";
import {
  recordedResults,
  writeRecordedResults,
} from "../fakes/differential/recorded";
import { SCENARIOS } from "../fakes/differential/scenarios";
import { type FakeServices, startFakeServices } from "../fakes/fake-services";
import { sandboxBackend } from "./helpers/backend";

const RECORD = process.env.CONTRACT_RECORD === "1";

let services: FakeServices;
const sandbox: Results = {};

beforeAll(async () => {
  services = await startFakeServices(0);
});

afterAll(async () => {
  await services.stop();
  if (RECORD && Object.keys(sandbox).length === SCENARIOS.length) {
    writeRecordedResults(sandbox);
    console.info("Wrote the sandbox results to stripe-results.json");
  }
});

describe("differential: the fake Stripe against the sandbox", () => {
  it.each(SCENARIOS)("$name", async (scenario) => {
    services.reset();
    const real = normalize(await scenario.run(sandboxBackend()));
    const fake = normalize(await scenario.run(fakeBackend(services)));
    sandbox[scenario.name] = real;
    console.info(`${scenario.name}: ${JSON.stringify(real)}`);

    const differences = [
      ...diffResults(
        { [scenario.name]: real },
        { [scenario.name]: fake },
        { expected: "Stripe", actual: "the fake" },
      ),
      ...(RECORD || scenario.awaitingRecording
        ? []
        : diffResults(
            { [scenario.name]: recordedResults().results[scenario.name] },
            { [scenario.name]: real },
            { expected: "recorded", actual: "Stripe" },
          )),
    ];
    expect(differences).toEqual([]);
  });
});
