import { createRoute, z } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";
import { app } from "@/api/app";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

vi.mock("@/lib/auth");
vi.mock("@/lib/logger");
vi.mock("@/lib/prisma");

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
  it("responds to health without a key after it pings the database", async () => {
    vi.mocked(db.$runCommandRaw).mockResolvedValueOnce({ ok: 1 });

    const response = await app.request("/api/v0/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(db.$runCommandRaw).toHaveBeenCalledWith({ ping: 1 });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 503 from health and hides the error when the database fails", async () => {
    vi.mocked(db.$runCommandRaw).mockRejectedValueOnce(
      new Error("Prisma Client could not locate the Query Engine"),
    );

    const response = await app.request("/api/v0/health");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
  });

  it("serves an OpenAPI 3.1 document with the bearer scheme", async () => {
    const response = await app.request("/api/v0/openapi");
    const doc = await response.json();

    expect(response.status).toBe(200);
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.security).toEqual([{ bearer: [] }]);
    expect(doc.components.securitySchemes.bearer).toEqual({
      type: "http",
      scheme: "bearer",
    });
    expect(doc.paths["/api/v0/health"].get.security).toEqual([]);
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
