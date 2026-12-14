import { logger } from "@/lib/logger";
import { findDuplicatePayoutTransfers } from "@/scripts/duplicate-payout-transfers";
import { findDuplicatePayouts } from "@/scripts/duplicate-payouts";
import {
  findBrokenReferences,
  formatBrokenReference,
} from "@/scripts/find-broken-references";
import { loadReferenceChecks } from "@/scripts/reference-checks";

type Problem = { fields: object; message: string };

type Gate = { name: string; fix: string; find: () => Promise<Problem[]> };

export type GateResult = { gate: string; problems: number; fix: string };

const GATES: Gate[] = [
  {
    name: "references",
    fix: "Fix each broken reference that `pnpm script:check-references` lists.",
    find: async () =>
      findBrokenReferences(await loadReferenceChecks()).map((reference) => ({
        fields: reference,
        message: formatBrokenReference(reference),
      })),
  },
  {
    name: "duplicate-payouts",
    fix: "An admin resolves each line item with more than one payout by hand.",
    find: async () =>
      (await findDuplicatePayouts()).map((report) => ({
        fields: report,
        message: "Line item has more than one payout",
      })),
  },
  {
    name: "duplicate-payout-transfers",
    fix: "An admin resolves each transfer held by more than one payout by hand.",
    find: async () =>
      (await findDuplicatePayoutTransfers()).map((report) => ({
        fields: report,
        message: "Transfer is held by more than one payout",
      })),
  },
];

export async function runGates(): Promise<GateResult[]> {
  const results: GateResult[] = [];
  for (const gate of GATES) {
    const problems = await gate.find();
    for (const { fields, message } of problems) {
      logger.warn({ gate: gate.name, ...fields }, message);
    }
    results.push({ gate: gate.name, problems: problems.length, fix: gate.fix });
  }
  return results;
}
