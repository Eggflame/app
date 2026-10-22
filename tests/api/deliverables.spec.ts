import { expect, test } from "@playwright/test";
import { bearer, seedOrganizationApiKey } from "../helpers/api-keys";
import { type SessionCookie, signInAsAdmin } from "../helpers/auth";
import { seedDeliverables } from "../helpers/seed";
import { SHORT_LINK_BASE_URL } from "../setup/sandbox";

let adminCookies: SessionCookie[];

test.beforeAll(async () => {
  adminCookies = await signInAsAdmin();
});

const forbiddenKeys = /"(amount|clickCount|excluded|internalNotes)"/;

test.describe("GET /api/v0/deliverables/{id}", () => {
  test("returns a tracked deliverable with the filtered click count", async ({
    request,
  }) => {
    const seeded = await seedDeliverables("completed");
    const key = await seedOrganizationApiKey(
      adminCookies,
      seeded.brand.organizationId,
    );

    const response = await request.get(
      `/api/v0/deliverables/${seeded.trackedDeliverableId}`,
      { headers: bearer(key) },
    );
    const text = await response.text();

    expect(response.status()).toBe(200);
    expect(text).not.toMatch(forbiddenKeys);
    expect(JSON.parse(text)).toEqual({
      id: seeded.trackedDeliverableId,
      campaign: { id: seeded.campaign.campaignId, name: seeded.campaign.name },
      creator: { id: seeded.creator.creatorId, name: seeded.creator.name },
      channel: {
        id: seeded.channel.channelId,
        name: seeded.channel.handle,
        platform: "youtube",
      },
      brief: "## Tracked\n\nShow it.",
      status: "pending",
      publishedUrl: "https://www.youtube.com/watch?v=seeded",
      trackedLinkUrl: `${SHORT_LINK_BASE_URL}/${seeded.slug}`,
      clicks: 7,
    });
  });

  test("returns null clicks for an untracked deliverable", async ({
    request,
  }) => {
    const seeded = await seedDeliverables("active");
    const key = await seedOrganizationApiKey(
      adminCookies,
      seeded.brand.organizationId,
    );

    const response = await request.get(
      `/api/v0/deliverables/${seeded.untrackedDeliverableId}`,
      { headers: bearer(key) },
    );
    const text = await response.text();

    expect(response.status()).toBe(200);
    expect(text).not.toMatch(forbiddenKeys);
    expect(JSON.parse(text)).toMatchObject({
      channel: null,
      trackedLinkUrl: null,
      clicks: null,
    });
  });

  test("returns 404 for a deliverable on a draft campaign or of another brand", async ({
    request,
  }) => {
    const draft = await seedDeliverables("draft");
    const other = await seedDeliverables("active");
    const key = await seedOrganizationApiKey(
      adminCookies,
      draft.brand.organizationId,
    );

    for (const id of [
      draft.trackedDeliverableId,
      other.trackedDeliverableId,
      "000000000000000000000000",
      "not-an-id",
    ]) {
      const response = await request.get(`/api/v0/deliverables/${id}`, {
        headers: bearer(key),
      });

      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({
        ok: false,
        message: "Not found",
      });
    }
  });

  test("appears in the OpenAPI document", async ({ request }) => {
    const doc = await (await request.get("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/deliverables/{id}"]?.get;

    expect(operation.operationId).toBe("getDeliverable");
    expect(
      operation.responses["200"].content["application/json"].schema,
    ).toEqual({ $ref: "#/components/schemas/Deliverable" });
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["401", "404", "429"]),
    );
    expect(doc.components.schemas.Deliverable.example.clicks).toEqual(
      expect.any(Number),
    );
  });
});
