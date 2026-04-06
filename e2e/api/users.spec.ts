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

test.describe("Users API", () => {
  let createdUserId: string;

  test("can create a user via API", async ({ request }) => {
    const response = await request.post("/api/users", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        name: "API Test User",
        email: `api-test-${Date.now()}@test.com`,
        role: "user",
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("API Test User");
    createdUserId = body.id;
  });

  test("can list users via API", async ({ request }) => {
    const response = await request.get("/api/users", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(Array.isArray(body)).toBeTruthy();
  });

  test("can get a user by ID via API", async ({ request }) => {
    test.skip(!createdUserId, "No user created");

    const response = await request.get(`/api/users/${createdUserId}`, {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("API Test User");
  });

  test("can update a user via API", async ({ request }) => {
    test.skip(!createdUserId, "No user created");

    const response = await request.patch(`/api/users/${createdUserId}`, {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        name: "Updated API Test User",
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.name).toBe("Updated API Test User");
  });

  test("can delete a user via API", async ({ request }) => {
    test.skip(!createdUserId, "No user created");

    const response = await request.delete(`/api/users/${createdUserId}`, {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.deleted).toBe(true);
  });

  test("returns 401 without API key", async ({ request }) => {
    const response = await request.get("/api/users");
    expect(response.status()).toBe(401);
  });
});
