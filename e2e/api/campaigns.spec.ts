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

test.describe("Campaigns API", () => {
  let createdCampaignId: string;

  test("can create a campaign via API", async ({ request }) => {
    const response = await request.post("/api/campaigns", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        name: "API Test Campaign",
        brief: "Created via E2E API test",
        budget: 5000,
        status: "draft",
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("API Test Campaign");
    createdCampaignId = body.id;
  });

  test("can list campaigns via API", async ({ request }) => {
    const response = await request.get("/api/campaigns", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(Array.isArray(body)).toBeTruthy();
  });

  test("can get a campaign by ID via API", async ({ request }) => {
    // Skip if no campaign was created
    test.skip(!createdCampaignId, "No campaign created to fetch");

    const response = await request.get(`/api/campaigns/${createdCampaignId}`, {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("API Test Campaign");
  });

  test("can update a campaign via API", async ({ request }) => {
    test.skip(!createdCampaignId, "No campaign created to update");

    const response = await request.patch(
      `/api/campaigns/${createdCampaignId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
          "Content-Type": "application/json",
        },
        data: {
          name: "Updated API Test Campaign",
        },
      },
    );

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("Updated API Test Campaign");
  });

  test("can delete a campaign via API", async ({ request }) => {
    test.skip(!createdCampaignId, "No campaign created to delete");

    const response = await request.delete(
      `/api/campaigns/${createdCampaignId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
        },
      },
    );

    expect(response.ok()).toBeTruthy();
  });

  test("returns 401 without API key", async ({ request }) => {
    const response = await request.get("/api/campaigns");
    expect(response.status()).toBe(401);
  });

  test("read-only key cannot create campaigns", async ({ request }) => {
    const response = await request.post("/api/campaigns", {
      headers: {
        Authorization: `Bearer ${seedData.readOnlyApiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        name: "Should Fail",
        brief: "This should be forbidden",
      },
    });

    expect(response.status()).toBe(403);
  });

  test("read-only key can list campaigns", async ({ request }) => {
    const response = await request.get("/api/campaigns", {
      headers: {
        Authorization: `Bearer ${seedData.readOnlyApiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
  });
});
