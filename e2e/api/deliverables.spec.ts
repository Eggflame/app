import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

type SeedData = {
  apiKey: string;
  readOnlyApiKey: string;
  brandOrgId: string;
};

let seedData: SeedData;

test.beforeAll(() => {
  const seedDataPath = path.join(__dirname, "..", ".auth", "seed-data.json");
  seedData = JSON.parse(readFileSync(seedDataPath, "utf-8"));
});

test.describe("Deliverables API", () => {
  let campaignId: string;
  let createdDeliverableId: string;

  test("setup: create a campaign for deliverables", async ({ request }) => {
    const response = await request.post("/api/campaigns", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        name: "Deliverable Test Campaign",
        status: "draft",
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    campaignId = body.id;
  });

  test("can create a deliverable via API", async ({ request }) => {
    test.skip(!campaignId, "No campaign created");

    const response = await request.post("/api/deliverables", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        title: "API Test Deliverable",
        description: "Created via E2E test",
        status: "pending",
        campaignId,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.title).toBe("API Test Deliverable");
    createdDeliverableId = body.id;
  });

  test("can list deliverables via API", async ({ request }) => {
    const response = await request.get("/api/deliverables", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(Array.isArray(body)).toBeTruthy();
  });

  test("can get a deliverable by ID via API", async ({ request }) => {
    test.skip(!createdDeliverableId, "No deliverable created");

    const response = await request.get(
      `/api/deliverables/${createdDeliverableId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
        },
      },
    );

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.title).toBe("API Test Deliverable");
  });

  test("can update a deliverable via API", async ({ request }) => {
    test.skip(!createdDeliverableId, "No deliverable created");

    const response = await request.patch(
      `/api/deliverables/${createdDeliverableId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
          "Content-Type": "application/json",
        },
        data: {
          title: "Updated API Test Deliverable",
          status: "submitted",
        },
      },
    );

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.title).toBe("Updated API Test Deliverable");
  });

  test("can delete a deliverable via API", async ({ request }) => {
    test.skip(!createdDeliverableId, "No deliverable created");

    const response = await request.delete(
      `/api/deliverables/${createdDeliverableId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
        },
      },
    );

    expect(response.ok()).toBeTruthy();
  });

  test("returns 401 without API key", async ({ request }) => {
    const response = await request.get("/api/deliverables");
    expect(response.status()).toBe(401);
  });
});
