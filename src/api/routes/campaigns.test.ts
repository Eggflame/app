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

  it("returns an empty list for a creator key without querying", async () => {
    asKind("creator");

    const response = await list();

    expect(await response.json()).toEqual({ data: [], nextCursor: null });
    expect(db.campaign.findMany).not.toHaveBeenCalled();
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
