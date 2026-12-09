import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  findCampaign,
  findDeliverable,
  listCampaigns,
  listInvoices,
  listPayouts,
  type OrganizationKind,
} from "@/api/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const RUNS = { numRuns: 100 };

const KINDS: readonly OrganizationKind[] = ["brand", "creator"];
const ALLOWED_STATUSES: Record<OrganizationKind, readonly string[]> = {
  brand: ["active", "completed", "cancelled"],
  creator: ["active", "completed"],
};
const BRAND_MONEY_KEY =
  /^(amount|platformFee\w*|stripeInvoiceAmount\w*|stripeInvoiceTax|stripeInvoiceTotal\w*|stripeInvoiceSubtotal\w*|fundsAvailableAt|feeShare\w*)$/;

const organizationId = fc.oneof(
  fc.stringMatching(/^[0-9a-f]{24}$/),
  fc.string({ minLength: 1, maxLength: 30 }),
);
const objectId = fc.stringMatching(/^[0-9a-f]{24}$/);
const kind = fc.constantFrom(...KINDS);
const cursor = fc.option(fc.oneof(objectId, fc.string({ maxLength: 12 })), {
  nil: undefined,
});
const pageSize = fc.integer({ min: 1, max: 100 });

type Call = { model: string; method: string; args: unknown };

const MODELS = ["campaign", "deliverable", "invoice", "payout"] as const;
const METHODS = ["findMany", "findFirst"] as const;

function recordedCalls(): Call[] {
  return MODELS.flatMap((model) =>
    METHODS.flatMap((method) =>
      vi
        .mocked(db[model][method] as (...args: never[]) => unknown)
        .mock.calls.map((args) => ({ model, method, args: args[0] })),
    ),
  );
}

function entries(value: unknown): [string, unknown][] {
  return typeof value === "object" && value !== null
    ? Object.entries(value)
    : [];
}

function deepEntries(value: unknown): [string, unknown][] {
  return entries(value).flatMap(([key, child]) => [
    [key, child] as [string, unknown],
    ...(Array.isArray(child) ? child.flatMap(deepEntries) : deepEntries(child)),
  ]);
}

function part(args: unknown, key: "where" | "select"): unknown {
  return entries(args).find(([name]) => name === key)?.[1];
}

function scopedTo(where: unknown, id: string): boolean {
  return deepEntries(where).some(
    ([key, value]) => key === "organizationId" && value === id,
  );
}

function statusLists(where: unknown): string[][] {
  return deepEntries(where)
    .filter(([key]) => key === "status")
    .flatMap(([, value]) => entries(value))
    .filter(([operator]) => operator === "in")
    .map(([, list]) => (Array.isArray(list) ? list.map(String) : []));
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.campaign.findMany, []);
  resolve(db.campaign.findFirst, {
    id: "c1",
    name: "Campaign",
    status: "active",
    currency: "EUR",
    brief: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    activatedAt: null,
    completedAt: null,
    brand: { id: "b1", organization: { name: "Brand" } },
  });
  resolve(db.campaignLineItem.findMany, []);
  resolve(db.deliverable.findMany, []);
  resolve(db.deliverable.findFirst, null);
  resolve(db.invoice.findMany, []);
  resolve(db.payout.findMany, []);
});

async function runEveryQuery(
  org: string,
  organizationKind: OrganizationKind,
  id: string,
  page: { cursor: string | undefined; pageSize: number },
) {
  const scope = { organizationId: org, kind: organizationKind };
  await listCampaigns({ ...scope, ...page });
  await findCampaign({ ...scope, id });
  await findDeliverable({ ...scope, id });
  await listInvoices({ ...scope, ...page });
  await listPayouts({ ...scope, ...page });
}

describe("public API scope isolation", () => {
  it("scopes every query to the caller's organization, directly or through a campaign it owns", async () => {
    await fc.assert(
      fc.asyncProperty(
        organizationId,
        kind,
        objectId,
        cursor,
        pageSize,
        async (org, organizationKind, id, pageCursor, size) => {
          vi.clearAllMocks();
          await runEveryQuery(org, organizationKind, id, {
            cursor: pageCursor,
            pageSize: size,
          });

          const calls = recordedCalls();
          expect(calls.length).toBeGreaterThan(0);
          const ownedCampaignLookup = calls.some(
            (call) =>
              call.model === "campaign" &&
              call.method === "findFirst" &&
              scopedTo(part(call.args, "where"), org) &&
              deepEntries(part(call.args, "where")).some(
                ([key, value]) => key === "id" && value === id,
              ),
          );
          for (const call of calls) {
            const where = part(call.args, "where");
            const viaOwnedCampaign =
              call.model === "deliverable" &&
              ownedCampaignLookup &&
              deepEntries(where).some(
                ([key, value]) => key === "campaignId" && value === id,
              );
            expect(
              scopedTo(where, org) || viaOwnedCampaign,
              `${call.model}.${call.method} lost the organization scope`,
            ).toBe(true);
          }
        },
      ),
      RUNS,
    );
  });

  it("never reaches a model that the organization kind has no scope for", async () => {
    await fc.assert(
      fc.asyncProperty(
        organizationId,
        objectId,
        cursor,
        pageSize,
        async (org, id, pageCursor, size) => {
          vi.clearAllMocks();
          await runEveryQuery(org, "creator", id, {
            cursor: pageCursor,
            pageSize: size,
          });
          expect(recordedCalls().some((call) => call.model === "invoice")).toBe(
            false,
          );

          vi.clearAllMocks();
          await runEveryQuery(org, "brand", id, {
            cursor: pageCursor,
            pageSize: size,
          });
          expect(recordedCalls().some((call) => call.model === "payout")).toBe(
            false,
          );
        },
      ),
      RUNS,
    );
  });

  it("keeps draft campaigns out for everyone and cancelled campaigns out for creators", async () => {
    await fc.assert(
      fc.asyncProperty(
        organizationId,
        kind,
        objectId,
        cursor,
        pageSize,
        async (org, organizationKind, id, pageCursor, size) => {
          vi.clearAllMocks();
          await runEveryQuery(org, organizationKind, id, {
            cursor: pageCursor,
            pageSize: size,
          });

          const calls = recordedCalls();
          for (const call of calls) {
            const lists = statusLists(part(call.args, "where"));
            for (const list of lists) {
              expect(list.length).toBeGreaterThan(0);
              for (const status of list) {
                expect(ALLOWED_STATUSES[organizationKind]).toContain(status);
              }
            }
          }
          const campaignQueries = calls.filter(
            (call) => call.model === "campaign",
          );
          expect(campaignQueries.length).toBeGreaterThan(0);
          for (const call of campaignQueries) {
            expect(statusLists(part(call.args, "where"))).not.toHaveLength(0);
          }
          const deliverableLookup = calls.find(
            (call) =>
              call.model === "deliverable" && call.method === "findFirst",
          );
          expect(
            statusLists(part(deliverableLookup?.args, "where")),
          ).not.toHaveLength(0);
        },
      ),
      RUNS,
    );
  });

  it("never selects a brand money field for a creator", async () => {
    await fc.assert(
      fc.asyncProperty(
        organizationId,
        objectId,
        cursor,
        pageSize,
        async (org, id, pageCursor, size) => {
          vi.clearAllMocks();
          await runEveryQuery(org, "creator", id, {
            cursor: pageCursor,
            pageSize: size,
          });

          for (const call of recordedCalls()) {
            const keys = deepEntries(part(call.args, "select")).map(
              ([key]) => key,
            );
            for (const key of keys) {
              expect(key).not.toMatch(BRAND_MONEY_KEY);
            }
          }
        },
      ),
      RUNS,
    );
  });

  it("answers a creator's invoice list and a brand's payout list without a query", async () => {
    await fc.assert(
      fc.asyncProperty(organizationId, pageSize, async (org, size) => {
        vi.clearAllMocks();

        expect(
          await listInvoices({
            organizationId: org,
            kind: "creator",
            pageSize: size,
          }),
        ).toBeNull();
        expect(
          await listPayouts({
            organizationId: org,
            kind: "brand",
            pageSize: size,
          }),
        ).toBeNull();
        expect(recordedCalls()).toHaveLength(0);
      }),
      RUNS,
    );
  });

  it("rejects an id that is not an object id before any query", async () => {
    await fc.assert(
      fc.asyncProperty(
        organizationId,
        kind,
        fc.string({ maxLength: 30 }).filter((id) => !/^[0-9a-f]{24}$/.test(id)),
        async (org, organizationKind, id) => {
          vi.clearAllMocks();
          const scope = { organizationId: org, kind: organizationKind, id };

          expect(await findCampaign(scope)).toBeNull();
          expect(await findDeliverable(scope)).toBeNull();
          expect(recordedCalls()).toHaveLength(0);
        },
      ),
      RUNS,
    );
  });
});
