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

test.describe("Organizations API", () => {
  let createdOrgId: string;

  test("can create an organization via API", async ({ request }) => {
    const response = await request.post("/api/organizations", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        name: "API Test Organization",
        slug: "api-test-org",
        type: "brand",
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("API Test Organization");
    expect(body.type).toBe("brand");
    createdOrgId = body.id;
  });

  test("can list organizations via API", async ({ request }) => {
    const response = await request.get("/api/organizations", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(Array.isArray(body)).toBeTruthy();
  });

  test("can filter organizations by type", async ({ request }) => {
    const response = await request.get("/api/organizations?type=brand", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(Array.isArray(body)).toBeTruthy();
    for (const org of body) {
      expect(org.type).toBe("brand");
    }
  });

  test("can get an organization by ID via API", async ({ request }) => {
    test.skip(!createdOrgId, "No organization created");

    const response = await request.get(
      `/api/organizations/${createdOrgId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
        },
      },
    );

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("API Test Organization");
  });

  test("can update an organization via API", async ({ request }) => {
    test.skip(!createdOrgId, "No organization created");

    const response = await request.patch(
      `/api/organizations/${createdOrgId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
          "Content-Type": "application/json",
        },
        data: {
          name: "Updated API Test Organization",
        },
      },
    );

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("Updated API Test Organization");
  });

  test("can delete an organization via API", async ({ request }) => {
    test.skip(!createdOrgId, "No organization created");

    const response = await request.delete(
      `/api/organizations/${createdOrgId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
        },
      },
    );

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.deleted).toBe(true);
  });

  test("returns 401 without API key", async ({ request }) => {
    const response = await request.get("/api/organizations");
    expect(response.status()).toBe(401);
  });
});
