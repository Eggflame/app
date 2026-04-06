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

test.describe("Channels API", () => {
  let createdChannelId: string;

  test("can create a channel via API", async ({ request }) => {
    const response = await request.post("/api/channels", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
        "Content-Type": "application/json",
      },
      data: {
        platform: "linkedin",
        handle: "testhandle",
        url: "https://linkedin.com/in/testhandle",
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.platform).toBe("linkedin");
    createdChannelId = body.id;
  });

  test("can list channels via API", async ({ request }) => {
    const response = await request.get("/api/channels", {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(Array.isArray(body)).toBeTruthy();
  });

  test("can get a channel by ID via API", async ({ request }) => {
    test.skip(!createdChannelId, "No channel created");

    const response = await request.get(`/api/channels/${createdChannelId}`, {
      headers: {
        Authorization: `Bearer ${seedData.apiKey}`,
      },
    });

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.platform).toBe("linkedin");
  });

  test("can update a channel via API", async ({ request }) => {
    test.skip(!createdChannelId, "No channel created");

    const response = await request.patch(
      `/api/channels/${createdChannelId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
          "Content-Type": "application/json",
        },
        data: {
          handle: "updatedhandle",
        },
      },
    );

    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.handle).toBe("updatedhandle");
  });

  test("can delete a channel via API", async ({ request }) => {
    test.skip(!createdChannelId, "No channel created");

    const response = await request.delete(
      `/api/channels/${createdChannelId}`,
      {
        headers: {
          Authorization: `Bearer ${seedData.apiKey}`,
        },
      },
    );

    expect(response.ok()).toBeTruthy();
  });

  test("returns 401 without API key", async ({ request }) => {
    const response = await request.get("/api/channels");
    expect(response.status()).toBe(401);
  });
});
