import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { afterAll } from "vitest";
import { STRIPE_API_VERSION } from "@/config/stripe-api-version";
import { readContractKey } from "../guard";

export const runId =
  process.env.CONTRACT_RUN_ID ??
  `${Date.now()}-${randomBytes(3).toString("hex")}`;

export const stripe = new Stripe(readContractKey(), {
  apiVersion: STRIPE_API_VERSION,
});

export const contractMetadata = { contract_run: runId } as const;

type Cleanup = { label: string; run: () => Promise<unknown> };

const ORDER = [
  "invoice",
  "customer",
  "test-clock",
  "tax-rate",
  "account",
] as const;

type Kind = (typeof ORDER)[number];

const pending = new Map<Kind, Cleanup[]>();

export function track(kind: Kind, label: string, run: () => Promise<unknown>) {
  const list = pending.get(kind) ?? [];
  list.push({ label, run });
  pending.set(kind, list);
}

afterAll(async () => {
  for (const kind of ORDER) {
    for (const cleanup of (pending.get(kind) ?? []).reverse()) {
      try {
        await cleanup.run();
      } catch (error) {
        console.warn(
          `Cleanup failed for ${cleanup.label}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
  pending.clear();
}, 120_000);
