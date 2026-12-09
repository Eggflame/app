import { parseArgs } from "node:util";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { compareCampaign } from "./compare";
import { readStripeState } from "./read";
import { campaignSelect, type Mismatch } from "./types";

export const EXIT_OK = 0;
export const EXIT_MISMATCH = 1;
export const EXIT_REFUSED = 2;

const LIVE_KEY = /^(sk|rk)_live_/;

export async function runReconciler({
  argv,
  env,
  write,
}: {
  argv: string[];
  env: Record<string, string | undefined>;
  write: (line: string) => void;
}): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      campaign: { type: "string" },
      json: { type: "boolean", default: false },
      "confirm-live": { type: "boolean", default: false },
    },
  });

  if (LIVE_KEY.test(env.STRIPE_API_KEY ?? "") && !values["confirm-live"]) {
    write(
      "Refusing to run: STRIPE_API_KEY is a live key. A run against production needs explicit operator approval. Pass --confirm-live once you have it.",
    );
    return EXIT_REFUSED;
  }

  // biome-ignore lint/plugin/no-unbounded-find-many: the reconciler checks every campaign by design
  const campaigns = await db.campaign.findMany({
    where: values.campaign ? { id: values.campaign } : {},
    select: campaignSelect,
    orderBy: { createdAt: "asc" },
  });

  const mismatches: Mismatch[] = [];
  for (const campaign of campaigns) {
    const state = await readStripeState(stripe, campaign);
    mismatches.push(...compareCampaign(campaign, state));
  }

  if (values.json) {
    write(JSON.stringify({ campaigns: campaigns.length, mismatches }, null, 2));
  } else {
    for (const mismatch of mismatches) {
      write(
        `campaign ${mismatch.campaignId} ${mismatch.kind} ${mismatch.entityId} db=${JSON.stringify(mismatch.db)} stripe=${JSON.stringify(mismatch.stripe)}`,
      );
    }
    write(
      `${mismatches.length} mismatches across ${campaigns.length} campaigns checked`,
    );
  }

  return mismatches.length > 0 ? EXIT_MISMATCH : EXIT_OK;
}
