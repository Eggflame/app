import type { FakeStripeClient } from "../fakes";
import { seedAdmin } from "../helpers/admin";
import {
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../helpers/seed";

export interface SeededIds {
  brandId: string;
  creatorId: string;
  campaignId: string;
}

type Scenario = (stripe: FakeStripeClient) => Promise<SeededIds>;

export const scenarios = {
  default: async (stripe) => {
    await seedAdmin();
    const creator = await seedCreatorWithVerifiedConnect(stripe, {
      name: "Sandbox Creator",
    });
    const { brand, campaign } = await seedPayoutScenario(stripe, {
      creator,
      brand: { name: "Acme Brand" },
      campaign: { name: "Acme Launch" },
    });
    return {
      brandId: brand.brandId,
      creatorId: creator.creatorId,
      campaignId: campaign.campaignId,
    };
  },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof scenarios;

export const isScenarioName = (name: string): name is ScenarioName =>
  Object.hasOwn(scenarios, name);
