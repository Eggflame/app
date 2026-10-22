import { expect, test } from "@playwright/test";

test.describe("public API v0 over HTTP", () => {
  test("responds to health without a key", async ({ request }) => {
    const response = await request.get("/api/v0/health");

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  test("serves an OpenAPI 3.1 document with the bearer scheme and both notices", async ({
    request,
  }) => {
    const response = await request.get("/api/v0/openapi");
    const doc = await response.json();

    expect(response.status()).toBe(200);
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.components.securitySchemes.bearer).toEqual({
      type: "http",
      scheme: "bearer",
    });
    expect(doc.info.description).toContain("can change without notice");
    expect(doc.info.description).toContain(
      "API keys come with the brand and creator portals",
    );
  });

  test("returns 404 in the envelope for unknown paths", async ({ request }) => {
    const response = await request.get("/api/v0/does-not-exist");

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
  });
});
