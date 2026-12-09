import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth");
vi.mock("@/lib/logger");
vi.mock("@/lib/prisma");

import { app } from "@/api/app";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { reject, resolve } from "@/test/helpers";

const RUNS = { numRuns: 300 };
const INTERNAL = "MongoServerError: internal-detail at db.eggflame.internal";
const OBJECT_ID = "6650f1c2a4b3c2d1e0f9a8b7";

const OPEN_PAGES = ["/api/v0", "/api/v0/openapi"];

const documented = await (await app.request("/api/v0/openapi")).json();

const routes = Object.entries(
  documented.paths as Record<
    string,
    { get: { responses: Record<string, unknown> } }
  >,
).map(([path, operations]) => ({
  pattern: new RegExp(`^${path.replace(/\{[^}]+\}/g, "[^/]+")}$`),
  statuses: Object.keys(operations.get.responses).map(Number),
}));

const text = fc.oneof(
  fc.string({ unit: "grapheme", maxLength: 40 }),
  fc.constantFrom(
    OBJECT_ID,
    "1",
    "100",
    "101",
    "0",
    "-1",
    "1e400",
    "NaN",
    "",
    "__proto__",
    "constructor",
    "..",
    '{"$ne":null}',
  ),
);

const segment = text.map((value) => encodeURIComponent(value));

const path = fc.oneof(
  fc.constantFrom(
    "/api/v0/health",
    "/api/v0/campaigns",
    "/api/v0/invoices",
    "/api/v0/payouts",
    "/api/v0/openapi",
  ),
  fc
    .tuple(
      fc.constantFrom("campaigns", "deliverables", "invoices", "payouts"),
      fc.oneof(segment, fc.constantFrom("%E0%A4%A", "%", "%00", "a/b")),
    )
    .map(([resource, id]) => `/api/v0/${resource}/${id}`),
  fc.webPath().map((webPath) => `/api/v0${webPath}`),
);

const queryKey = fc.oneof(
  fc.constantFrom("cursor", "pageSize", "pageSize[]", "__proto__"),
  segment,
);

const query = fc.oneof(
  fc
    .array(fc.tuple(queryKey, segment), { maxLength: 4 })
    .map((pairs) => pairs.map((pair) => pair.join("=")).join("&")),
  fc.constantFrom("pageSize=%E0%A4%A", "&&&", "=", "cursor", "%"),
);

const headerValue = fc
  .string({ unit: "binary-ascii", maxLength: 60 })
  .map((value) => value.replace(/[\0\r\n]/g, ""));

const headers = fc.record(
  {
    authorization: fc.oneof(
      { weight: 3, arbitrary: fc.constant("Bearer key") },
      headerValue,
      headerValue.map((value) => `Bearer ${value}`),
    ),
    accept: headerValue,
    "content-type": headerValue,
    cookie: headerValue,
    "x-forwarded-for": headerValue,
    "x-http-method-override": headerValue,
  },
  { requiredKeys: [] },
);

const method = fc.oneof(
  { weight: 6, arbitrary: fc.constant("GET") },
  fc.constantFrom("HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"),
);

const caller = fc.constantFrom(
  "brand",
  "creator",
  "neither",
  "invalid",
  "limited",
);

const request = fc.record({ path, query, headers, method, caller });

type Fuzzed = typeof request extends fc.Arbitrary<infer T> ? T : never;

function actAs(who: Fuzzed["caller"]) {
  const valid = who !== "invalid" && who !== "limited";
  resolve(
    auth.api.verifyApiKey,
    valid
      ? { valid, error: null, key: { referenceId: "org_1" } }
      : {
          valid,
          error: {
            code: who === "limited" ? "RATE_LIMITED" : "INVALID_API_KEY",
            message: "Rejected",
          },
          key: null,
        },
  );
  resolve(db.organization.findUnique, {
    brand: who === "brand" ? { id: "brand_1" } : null,
    creator: who === "creator" ? { id: "creator_1" } : null,
  });
}

const send = ({ path, query, headers, method }: Fuzzed) =>
  app.request(`${path}?${query}`, {
    method,
    headers: headers as Record<string, string>,
  });

function healthyDatabase() {
  resolve(db.$runCommandRaw, { ok: 1 });
  resolve(db.campaign.findMany, []);
  resolve(db.campaign.findFirst, null);
  resolve(db.deliverable.findFirst, null);
  resolve(db.invoice.findMany, []);
  resolve(db.payout.findMany, []);
}

beforeEach(healthyDatabase);

const OWN = { organizationId: "org_1", id: OBJECT_ID, marker: "own-record" };
const FOREIGN = {
  organizationId: "org_2",
  id: "6650f1c2a4b3c2d1e0f9a8ff",
  marker: "foreign-record",
};

function rowOf({ id, marker, organizationId }: typeof OWN) {
  const campaign = { id, name: marker };
  const createdAt = new Date("2026-03-02T09:00:00.000Z");
  const party = { id: marker, organization: { name: marker } };
  const shared = { id, organizationId, campaignId: id, createdAt };
  return {
    campaign: {
      ...shared,
      name: marker,
      status: "active",
      currency: "EUR",
      brief: null,
      activatedAt: null,
      completedAt: null,
      brand: party,
    },
    deliverable: {
      ...shared,
      description: marker,
      status: "pending",
      publishedUrl: null,
      channel: null,
      trackedLink: null,
      lineItem: { campaign, creator: party },
    },
    invoice: {
      ...shared,
      campaign,
      currency: marker,
      stripeInvoiceNumber: marker,
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 100,
      stripeInvoiceAmountPaid: 0,
      stripeInvoiceTax: 0,
      stripeInvoiceHostedUrl: null,
      stripeInvoicePdf: null,
      stripeInvoiceDueDate: null,
      stripeInvoicePaidAt: null,
      stripeInvoiceVoidedAt: null,
    },
    payout: {
      ...shared,
      campaign,
      stripeTransferId: null,
      stripeTransferAmount: null,
      stripeTransferCurrency: null,
      creatorCurrencyAmount: null,
      creatorCurrency: null,
      selfBilledInvoice: null,
    },
  };
}

function valuesOf(where: unknown, name: string): unknown[] {
  if (typeof where !== "object" || where === null) return [];
  return Object.entries(where).flatMap(([key, value]) =>
    key === name && typeof value === "string" ? [value] : valuesOf(value, name),
  );
}

function twoOrganizations() {
  const matching = (model: keyof ReturnType<typeof rowOf>, args: unknown) => {
    const { where } = args as { where: { id?: unknown } };
    return [OWN, FOREIGN]
      .filter((owner) =>
        valuesOf(where, "organizationId").every(
          (value) => value === owner.organizationId,
        ),
      )
      .filter((owner) =>
        valuesOf(where, "campaignId").every((value) => value === owner.id),
      )
      .filter((owner) => typeof where.id !== "string" || where.id === owner.id)
      .map((owner) => rowOf(owner)[model]);
  };
  const many = (model: keyof ReturnType<typeof rowOf>) =>
    (async (args: unknown) => matching(model, args)) as never;
  const first = (model: keyof ReturnType<typeof rowOf>) =>
    (async (args: unknown) => matching(model, args)[0] ?? null) as never;

  vi.mocked(db.campaign.findMany).mockImplementation(many("campaign"));
  vi.mocked(db.campaign.findFirst).mockImplementation(first("campaign"));
  vi.mocked(db.campaignLineItem.findMany).mockImplementation(
    (async () => []) as never,
  );
  vi.mocked(db.deliverable.findMany).mockImplementation(many("deliverable"));
  vi.mocked(db.deliverable.findFirst).mockImplementation(first("deliverable"));
  vi.mocked(db.invoice.findMany).mockImplementation(many("invoice"));
  vi.mocked(db.payout.findMany).mockImplementation(many("payout"));
}

const scopedPath = fc.oneof(
  fc.constantFrom("/api/v0/campaigns", "/api/v0/invoices", "/api/v0/payouts"),
  fc
    .tuple(
      fc.constantFrom("campaigns", "deliverables"),
      fc.constantFrom(OWN.id, FOREIGN.id),
    )
    .map(([resource, id]) => `/api/v0/${resource}/${id}`),
);

const forged = (names: string[], value: string) =>
  fc
    .subarray(names)
    .map((chosen) => chosen.map((name) => [name, value] as [string, string]));

const hostileParams = fc
  .tuple(
    forged(
      [
        "org",
        "organization",
        "organizationId",
        "organization-id",
        "referenceId",
      ],
      FOREIGN.organizationId,
    ),
    forged(["id", "brandId", "creatorId", "campaignId", "cursor"], FOREIGN.id),
  )
  .map(([organizations, ids]) => [...organizations, ...ids]);

describe("public API v0 under fuzzed requests", () => {
  it("answers every request with a documented status and envelope", async () => {
    expect(routes.length).toBeGreaterThan(5);

    await fc.assert(
      fc.asyncProperty(request, async (fuzzed) => {
        actAs(fuzzed.caller);
        const response = await send(fuzzed);
        const pathname = new URL(fuzzed.path, "http://localhost").pathname;
        const route = routes.find(({ pattern }) => pattern.test(pathname));
        const read = fuzzed.method === "GET" || fuzzed.method === "HEAD";

        const rejected = ["invalid", "neither", "limited"];
        const keyed = route && pathname !== "/api/v0/health";

        if (read && keyed && rejected.includes(fuzzed.caller)) {
          expect([401, 429, 404]).toContain(response.status);
        } else if (read && route) {
          expect([...route.statuses, 404]).toContain(response.status);
        } else if (read && OPEN_PAGES.includes(pathname)) {
          expect(response.status).toBe(200);
        } else {
          expect(response.status).toBe(404);
        }

        if (fuzzed.method === "HEAD" || response.status === 200) return;

        const body = await response.json();
        expect(body.ok).toBe(false);
        expect(typeof body.message).toBe("string");
        expect(Object.keys(body).sort()).toEqual(
          response.status === 422
            ? ["details", "message", "ok"]
            : ["message", "ok"],
        );
      }),
      RUNS,
    );
  });

  it("never lets an internal message out when a dependency fails", async () => {
    await fc.assert(
      fc.asyncProperty(
        request,
        fc.constantFrom("auth", "organization", "data"),
        async (fuzzed, broken) => {
          const failure = new Error(INTERNAL);
          actAs(fuzzed.caller);
          healthyDatabase();

          if (broken === "auth") reject(auth.api.verifyApiKey, failure);
          if (broken === "organization") {
            reject(db.organization.findUnique, failure);
          }
          if (broken === "data") {
            for (const query of [
              db.$runCommandRaw,
              db.campaign.findMany,
              db.campaign.findFirst,
              db.deliverable.findFirst,
              db.invoice.findMany,
              db.payout.findMany,
            ]) {
              reject(query as () => Promise<unknown>, failure);
            }
          }

          const response = await send(fuzzed);
          const body = await response.text();

          expect(body).not.toContain("internal");
          for (const [, value] of response.headers) {
            expect(value).not.toContain("internal-detail");
          }
          if (response.status === 500 && fuzzed.method !== "HEAD") {
            expect(JSON.parse(body)).toEqual({
              ok: false,
              message: "Internal server error",
            });
          }
        },
      ),
      RUNS,
    );
  });

  it("never answers with another organization's data", async () => {
    twoOrganizations();

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom("brand", "creator"),
        scopedPath,
        hostileParams,
        async (who, path, params) => {
          actAs(who);
          const search = new URLSearchParams(params);
          const response = await app.request(`${path}?${search}`, {
            headers: {
              ...Object.fromEntries(
                params.map(([key, value]) => [`x-${key}`, value]),
              ),
              authorization: "Bearer key",
            },
          });

          expect(await response.text()).not.toContain(FOREIGN.marker);
        },
      ),
      RUNS,
    );
  });

  it("answers with the caller's own data, so the check above means something", async () => {
    twoOrganizations();

    for (const [who, path] of [
      ["brand", "/api/v0/campaigns"],
      ["brand", `/api/v0/campaigns/${OWN.id}`],
      ["brand", `/api/v0/deliverables/${OWN.id}`],
      ["brand", "/api/v0/invoices"],
      ["creator", "/api/v0/payouts"],
    ] as const) {
      actAs(who);
      const response = await app.request(path, {
        headers: { authorization: "Bearer key" },
      });

      expect(response.status).toBe(200);
      expect(await response.text()).toContain(OWN.marker);
    }
  });
});
