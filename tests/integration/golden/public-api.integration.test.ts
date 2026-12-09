import { describe, it } from "vitest";
import { app } from "@/api/app";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { auth } from "@/lib/auth";
import { prisma } from "../../helpers/db";
import {
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../../helpers/seed";
import { fake } from "../stripe";
import { expectGolden, Stabilizer, stableJson } from "./golden";

const PASSWORD = "IntegrationPassword1!";

async function apiKeyFor(organizationId: string): Promise<string> {
  const email = `owner-${organizationId}@golden.test`;
  const { user } = await auth.api.createUser({
    body: { name: "Golden owner", email, password: PASSWORD, role: "user" },
  });
  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerified: true },
  });
  await prisma.member.create({
    data: {
      organizationId,
      userId: user.id,
      role: "owner",
      createdAt: new Date(),
    },
  });
  const { headers } = await auth.api.signInEmail({
    body: { email, password: PASSWORD },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const created = await auth.api.createApiKey({
    body: { organizationId },
    headers: new Headers({ cookie }),
  });
  return created.key;
}

let brandKey: string;
let creatorKey: string;
let campaignId: string;
let deliverableId: string;

async function seed() {
  const creator = await seedCreatorWithVerifiedConnect(fake.client, {
    name: "Golden Creator",
  });
  const scenario = await seedPayoutScenario(fake.client, {
    invoiceStatus: "paid",
    deliverableApproved: true,
    creator,
    brand: { name: "Golden Brand", billingEmail: "billing@golden.test" },
    campaign: { name: "Golden Campaign", brief: "Golden brief" },
  });
  await adminReleaseSinglePayoutAction({ payoutId: scenario.payoutId });
  brandKey = await apiKeyFor(scenario.brand.organizationId);
  creatorKey = await apiKeyFor(creator.organizationId);
  campaignId = scenario.campaign.campaignId;
  const deliverable = await prisma.deliverable.findFirstOrThrow({
    where: { lineItemId: scenario.lineItemId },
  });
  deliverableId = deliverable.id;
}

async function get(path: string, key?: string) {
  const response = await app.request(path, {
    headers: key ? { authorization: `Bearer ${key}` } : {},
  });
  return { status: response.status, body: await response.json() };
}

describe("the public API responses", () => {
  it("the OpenAPI document", async () => {
    const { body } = await get("/api/v0/openapi");
    await expectGolden("api-openapi.json", stableJson(body));
  });

  describe("for a seeded released payout", () => {
    const cases: {
      name: string;
      as: "brand" | "creator" | "none";
      path: () => string;
    }[] = [
      { name: "health", as: "none", path: () => "/api/v0/health" },
      { name: "brand-campaigns", as: "brand", path: () => "/api/v0/campaigns" },
      {
        name: "brand-campaign",
        as: "brand",
        path: () => `/api/v0/campaigns/${campaignId}`,
      },
      {
        name: "brand-deliverable",
        as: "brand",
        path: () => `/api/v0/deliverables/${deliverableId}`,
      },
      { name: "brand-invoices", as: "brand", path: () => "/api/v0/invoices" },
      {
        name: "creator-campaigns",
        as: "creator",
        path: () => "/api/v0/campaigns",
      },
      {
        name: "creator-deliverable",
        as: "creator",
        path: () => `/api/v0/deliverables/${deliverableId}`,
      },
      { name: "creator-payouts", as: "creator", path: () => "/api/v0/payouts" },
      { name: "unauthorized", as: "none", path: () => "/api/v0/campaigns" },
    ];

    it("each endpoint answers with its golden", async () => {
      await seed();
      const stabilizer = new Stabilizer();
      for (const { name, as, path } of cases) {
        const key =
          as === "brand" ? brandKey : as === "creator" ? creatorKey : undefined;
        const { status, body } = await get(path(), key);
        await expectGolden(
          `api-${name}.json`,
          stableJson({ status, body }, stabilizer),
        );
      }
    });
  });
});
