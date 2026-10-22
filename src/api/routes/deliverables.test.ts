import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { app } from "@/api/app";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const id = "6650f1c2a4b3c2d1e0f9a8c1";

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

const deliverableRow = (
  trackedLink: {
    slug: string;
    clickCount: number;
    filteredClickCount: number;
  } | null,
) => ({
  id,
  description: "## Brief",
  status: "approved",
  publishedUrl: "https://youtube.com/watch?v=1",
  channel: { id: "ch_1", handle: "@jane", platform: "youtube" },
  trackedLink,
  lineItem: {
    campaign: { id: "c1", name: "Spring" },
    creator: { id: "cr_1", organization: { name: "Jane" } },
  },
});

const get = (deliverableId = id) =>
  app.request(`/api/v0/deliverables/${deliverableId}`, {
    headers: { authorization: "Bearer key" },
  });

describe("GET /deliverables/{id}", () => {
  beforeEach(() => {
    vi.mocked(db.deliverable.findFirst).mockReset();
    vi.stubEnv("SHORT_LINK_BASE_URL", "https://go.eggflame.com");
  });

  it("returns the deliverable with summaries and the filtered click count", async () => {
    asKind("brand");
    resolve(
      db.deliverable.findFirst,
      deliverableRow({
        slug: "b7k2m9xq",
        clickCount: 10,
        filteredClickCount: 7,
      }),
    );

    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id,
      campaign: { id: "c1", name: "Spring" },
      creator: { id: "cr_1", name: "Jane" },
      channel: { id: "ch_1", name: "@jane", platform: "youtube" },
      brief: "## Brief",
      status: "approved",
      publishedUrl: "https://youtube.com/watch?v=1",
      trackedLinkUrl: "https://go.eggflame.com/b7k2m9xq",
      clicks: 7,
    });
    expect(db.deliverable.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id,
          lineItem: {
            campaign: {
              brand: { organizationId: "org_1" },
              status: { in: ["active", "completed", "cancelled"] },
            },
          },
        },
      }),
    );
  });

  it("returns null clicks and link for an untracked deliverable", async () => {
    asKind("brand");
    resolve(db.deliverable.findFirst, {
      ...deliverableRow(null),
      channel: null,
    });

    const body = await (await get()).json();

    expect(body).toMatchObject({
      channel: null,
      trackedLinkUrl: null,
      clicks: null,
    });
  });

  it("selects no amounts and no internal notes", async () => {
    asKind("brand");
    resolve(db.deliverable.findFirst, null);

    await get();

    const select = vi.mocked(db.deliverable.findFirst).mock.calls[0][0]?.select;
    expect(JSON.stringify(select)).not.toMatch(/amount|internalNotes/i);
  });

  it("returns 404 when the scoped read finds nothing", async () => {
    asKind("brand");
    resolve(db.deliverable.findFirst, null);

    const response = await get();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
  });

  it("scopes a creator key to its own deliverables on visible campaigns", async () => {
    asKind("creator");
    resolve(db.deliverable.findFirst, deliverableRow(null));

    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id,
      creator: { id: "cr_1", name: "Jane" },
    });
    expect(db.deliverable.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id,
          lineItem: {
            creator: { organizationId: "org_1" },
            campaign: {
              lineItems: {
                some: {
                  creator: { organizationId: "org_1" },
                  deliverable: { isNot: null },
                },
              },
              status: { in: ["active", "completed", "cancelled"] },
            },
          },
        },
      }),
    );
  });

  it("returns 404 for a malformed id without querying", async () => {
    asKind("brand");

    const response = await get("not-an-id");

    expect(response.status).toBe(404);
    expect(db.deliverable.findFirst).not.toHaveBeenCalled();
  });

  it("documents the endpoint with its schema, errors and an example", async () => {
    const doc = await (await app.request("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/deliverables/{id}"].get;

    expect(operation.operationId).toBe("getDeliverable");
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["200", "401", "404", "429"]),
    );
    expect(doc.components.schemas.Deliverable.example).toMatchObject({
      clicks: expect.any(Number),
    });
    expect(doc.components.schemas.NotFoundError).toBeDefined();
  });
});
