import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { app } from "@/api/app";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const authorization = { authorization: "Bearer key" };

const asKind = (kind: "brand" | "creator") => {
  resolve(auth.api.verifyApiKey, {
    valid: true,
    error: null,
    key: { referenceId: "org_1" },
  });
  resolve(db.organization.findUnique, {
    brand: kind === "brand" ? { id: "brand_1" } : null,
    creator: kind === "creator" ? { id: "creator_1" } : null,
  });
};

const campaignRow = (id: string) => ({
  id,
  name: `Campaign ${id}`,
  status: "active",
  currency: "EUR",
  brief: "## Brief",
  createdAt: new Date("2026-03-02T09:00:00.000Z"),
  activatedAt: new Date("2026-03-09T09:00:00.000Z"),
  completedAt: null,
  brand: { id: "brand_1", organization: { name: "Acme" } },
});

const list = (query = "") =>
  app.request(`/api/v0/campaigns${query}`, { headers: authorization });

describe("GET /campaigns", () => {
  beforeEach(() => {
    vi.mocked(db.campaign.findMany).mockReset();
  });

  it("lists the brand's visible campaigns with summaries and ISO dates", async () => {
    asKind("brand");
    resolve(db.campaign.findMany, [campaignRow("c2"), campaignRow("c1")]);

    const response = await list();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: [
        {
          id: "c2",
          name: "Campaign c2",
          status: "active",
          brand: { id: "brand_1", name: "Acme" },
          currency: "EUR",
          brief: "## Brief",
          createdAt: "2026-03-02T09:00:00.000Z",
          activatedAt: "2026-03-09T09:00:00.000Z",
          completedAt: null,
        },
        expect.objectContaining({ id: "c1" }),
      ],
      nextCursor: null,
    });
    expect(db.campaign.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          brand: { organizationId: "org_1" },
          status: { in: ["active", "completed", "cancelled"] },
        },
        orderBy: { id: "desc" },
        take: 26,
      }),
    );
  });

  it("selects no amounts and no internal notes", async () => {
    asKind("brand");
    resolve(db.campaign.findMany, []);

    await list();

    const select = vi.mocked(db.campaign.findMany).mock.calls[0][0]?.select;
    expect(select).not.toHaveProperty("platformFeeAmount");
    expect(select).not.toHaveProperty("internalNotes");
    expect(select).not.toHaveProperty("lineItems");
  });

  it("returns a cursor when more rows exist and reads after it", async () => {
    asKind("brand");
    resolve(db.campaign.findMany, [
      campaignRow("c3"),
      campaignRow("c2"),
      campaignRow("c1"),
    ]);

    const cursor = "6650f1c2a4b3c2d1e0f9a8b7";
    const response = await list(`?pageSize=2&cursor=${cursor}`);
    const body = await response.json();

    expect(body.data.map((campaign: { id: string }) => campaign.id)).toEqual([
      "c3",
      "c2",
    ]);
    expect(body.nextCursor).toBe("c2");
    expect(db.campaign.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { lt: cursor } }),
        take: 3,
      }),
    );
  });

  it("scopes a creator key to campaigns where it has a deliverable", async () => {
    asKind("creator");
    resolve(db.campaign.findMany, [campaignRow("c1")]);

    const response = await list();

    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual([
      expect.objectContaining({
        id: "c1",
        brand: { id: "brand_1", name: "Acme" },
      }),
    ]);
    expect(db.campaign.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          lineItems: {
            some: {
              creator: { organizationId: "org_1" },
              deliverable: { isNot: null },
            },
          },
          status: { in: ["active", "completed", "cancelled"] },
        },
      }),
    );
  });

  it.each([
    "?pageSize=0",
    "?pageSize=101",
    "?pageSize=abc",
    "?cursor=not-an-id",
  ])("returns 422 for %s", async (query) => {
    asKind("brand");

    const response = await list(query);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      ok: false,
      message: "Validation failed",
    });
    expect(db.campaign.findMany).not.toHaveBeenCalled();
  });

  it("returns 401 before validating the query when the key is missing", async () => {
    const response = await app.request("/api/v0/campaigns?pageSize=abc");

    expect(response.status).toBe(401);
  });

  it("documents the endpoint with its schema, errors and an example", async () => {
    const doc = await (await app.request("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/campaigns"].get;

    expect(operation.operationId).toBe("listCampaigns");
    expect(operation.security).toBeUndefined();
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["200", "401", "422", "429"]),
    );
    expect(doc.components.schemas.Campaign.example).toMatchObject({
      status: "active",
      brand: { name: "Acme" },
    });
    expect(doc.components.schemas.Campaign.properties).not.toHaveProperty(
      "platformFeeAmount",
    );
  });
});

describe("GET /campaigns/{id}", () => {
  const id = "6650f1c2a4b3c2d1e0f9a8b7";
  const get = (campaignId = id) =>
    app.request(`/api/v0/campaigns/${campaignId}`, { headers: authorization });

  beforeEach(() => {
    vi.mocked(db.campaign.findFirst).mockReset();
    vi.mocked(db.deliverable.findMany).mockReset();
    vi.stubEnv("SHORT_LINK_BASE_URL", "https://go.eggflame.com");
  });

  it("returns the campaign with its deliverables", async () => {
    asKind("brand");
    resolve(db.campaign.findFirst, campaignRow(id));
    resolve(db.deliverable.findMany, [
      {
        id: "d1",
        description: "## Deliverable",
        status: "pending",
        publishedUrl: null,
        channel: null,
        trackedLink: null,
        lineItem: {
          campaign: { id, name: `Campaign ${id}` },
          creator: { id: "cr_1", organization: { name: "Jane" } },
        },
      },
    ]);

    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id,
      brand: { id: "brand_1", name: "Acme" },
      deliverables: [
        {
          id: "d1",
          campaign: { id, name: `Campaign ${id}` },
          creator: { id: "cr_1", name: "Jane" },
          channel: null,
          brief: "## Deliverable",
          status: "pending",
          trackedLinkUrl: null,
          clicks: null,
        },
      ],
    });
    expect(db.campaign.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id,
          brand: { organizationId: "org_1" },
          status: { in: ["active", "completed", "cancelled"] },
        },
      }),
    );
  });

  it("returns 404 without reading deliverables when the campaign is not visible", async () => {
    asKind("brand");
    resolve(db.campaign.findFirst, null);

    const response = await get();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
    expect(db.deliverable.findMany).not.toHaveBeenCalled();
  });

  it("reads only the creator's own deliverables for a creator key", async () => {
    asKind("creator");
    resolve(db.campaign.findFirst, campaignRow(id));
    resolve(db.deliverable.findMany, []);

    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id, deliverables: [] });
    expect(db.campaign.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id,
          lineItems: {
            some: {
              creator: { organizationId: "org_1" },
              deliverable: { isNot: null },
            },
          },
          status: { in: ["active", "completed", "cancelled"] },
        },
      }),
    );
    expect(db.deliverable.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          lineItem: { creator: { organizationId: "org_1" }, campaignId: id },
        },
      }),
    );
  });

  it("returns 404 for a malformed id without querying", async () => {
    asKind("brand");

    const response = await get("not-an-id");

    expect(response.status).toBe(404);
    expect(db.campaign.findFirst).not.toHaveBeenCalled();
  });

  it("documents the endpoint with its schema and errors", async () => {
    const doc = await (await app.request("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/campaigns/{id}"].get;

    expect(operation.operationId).toBe("getCampaign");
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["200", "401", "404", "429"]),
    );
    expect(
      doc.components.schemas.CampaignDetail.example.deliverables,
    ).toHaveLength(1);
  });
});
