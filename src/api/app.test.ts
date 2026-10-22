import { createRoute, z } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";
import { app } from "@/api/app";
import { logger } from "@/lib/logger";

vi.mock("@/lib/auth");
vi.mock("@/lib/logger");

app.get("/boom", () => {
  throw new Error("secret failure detail");
});

app.openapi(
  createRoute({
    method: "get",
    path: "/echo",
    request: { query: z.object({ count: z.coerce.number().int() }) },
    responses: { 200: { description: "Echo" } },
  }),
  (c) => c.json({ count: c.req.valid("query").count }, 200),
);

describe("public API v0", () => {
  it("responds to health without a key", async () => {
    const response = await app.request("/api/v0/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("serves an OpenAPI 3.1 document with the bearer scheme and both notices", async () => {
    const response = await app.request("/api/v0/openapi");
    const doc = await response.json();

    expect(response.status).toBe(200);
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.security).toEqual([{ bearer: [] }]);
    expect(doc.components.securitySchemes.bearer).toEqual({
      type: "http",
      scheme: "bearer",
    });
    expect(doc.info.description).toContain("can change without notice");
    expect(doc.info.description).toContain(
      "API keys come with the brand and creator portals",
    );
    expect(doc.paths["/api/v0/health"].get.security).toEqual([]);
  });

  it("serves the reference page", async () => {
    const response = await app.request("/api/v0");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("/api/v0/openapi");
  });

  it("returns 404 in the envelope for unknown paths", async () => {
    const response = await app.request("/api/v0/does-not-exist");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, message: "Not found" });
  });

  it("returns 422 with details when validation fails", async () => {
    const response = await app.request("/api/v0/echo?count=abc");
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body).toMatchObject({ ok: false, message: "Validation failed" });
    expect(body.details.fieldErrors.count).toBeDefined();
  });

  it("returns 500 in the envelope and hides the error", async () => {
    const response = await app.request("/api/v0/boom");

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      ok: false,
      message: "Internal server error",
    });
    expect(logger.error).toHaveBeenCalled();
  });
});
