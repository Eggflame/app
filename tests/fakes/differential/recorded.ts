import { readFileSync, writeFileSync } from "node:fs";
import { STRIPE_API_VERSION } from "@/config/stripe-api-version";
import { assertScrubbed, type Results } from "./compare";

const FILE = new URL("./stripe-results.json", import.meta.url);

type Recorded = { source: string; apiVersion: string; results: Results };

/** The Stripe results the fake must reproduce. */
export function recordedResults(): Recorded {
  return JSON.parse(readFileSync(FILE, "utf8")) as Recorded;
}

/** Only the contract run writes this, from normalized real Stripe results. */
export function writeRecordedResults(results: Results): void {
  assertScrubbed(results);
  const recorded: Recorded = {
    source: `Recorded from a Stripe sandbox run on ${new Date().toISOString().slice(0, 10)}.`,
    apiVersion: STRIPE_API_VERSION,
    results,
  };
  writeFileSync(FILE, `${JSON.stringify(recorded, null, 2)}\n`);
}
