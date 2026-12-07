import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import type { FakeStripeClient } from "../fakes";
import { seedAdmin } from "../helpers/admin";
import {
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../helpers/seed";
import {
  BRAND_DEMO_PASSWORD,
  type SeededBrandDemo,
  seedBrandDemo,
} from "./brand-demo";

export const CREATOR_DEMO_EMAIL = "creator@sandbox.dev";

export interface SeededIds {
  brandId: string;
  creatorId: string;
  campaignId: string;
  vectorbase: SeededBrandDemo;
}

type Scenario = (stripe: FakeStripeClient) => Promise<SeededIds>;

export const scenarios = {
  default: async (stripe) => {
    await seedAdmin();
    const creator = await seedCreatorWithVerifiedConnect(stripe, {
      name: "Sandbox Creator",
    });
    const owner = await auth.api.createUser({
      body: {
        name: "Sandbox Creator",
        email: CREATOR_DEMO_EMAIL,
        password: BRAND_DEMO_PASSWORD,
        role: "user",
      },
    });
    await db.user.update({
      where: { id: owner.user.id },
      data: { emailVerified: true },
    });
    await db.member.create({
      data: {
        organizationId: creator.organizationId,
        userId: owner.user.id,
        role: "owner",
        createdAt: new Date(),
      },
    });
    const { brand, campaign } = await seedPayoutScenario(stripe, {
      creator,
      brand: { name: "Acme Brand" },
      campaign: { name: "Acme Launch" },
    });
    const vectorbase = await seedBrandDemo(stripe);
    return {
      brandId: brand.brandId,
      creatorId: creator.creatorId,
      campaignId: campaign.campaignId,
      vectorbase,
    };
  },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof scenarios;

export const isScenarioName = (name: string): name is ScenarioName =>
  Object.hasOwn(scenarios, name);
