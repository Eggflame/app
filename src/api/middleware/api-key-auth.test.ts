import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth");
vi.mock("@/lib/prisma");

import type { AppContext } from "@/api/app";
import { apiKeyAuth } from "@/api/middleware/api-key-auth";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const app = new Hono<AppContext>()
  .use(apiKeyAuth)
  .get("/whoami", (c) =>
    c.json({ organizationId: c.var.organizationId, kind: c.var.kind }),
  );

const request = (authorization?: string) =>
  app.request(
    "/whoami",
    authorization ? { headers: { authorization } } : undefined,
  );

const validKey = (referenceId: string) =>
  resolve(auth.api.verifyApiKey, {
    valid: true,
    error: null,
    key: { referenceId },
  });

describe("apiKeyAuth", () => {
  beforeEach(() => {
    vi.mocked(auth.api.verifyApiKey).mockReset();
  });

  it("returns 401 without an Authorization header and skips verification", async () => {
    const response = await request();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      ok: false,
      message: "Missing API key",
    });
    expect(auth.api.verifyApiKey).not.toHaveBeenCalled();
  });

  it("returns 401 for a non-bearer Authorization header", async () => {
    const response = await request("Basic abc");

    expect(response.status).toBe(401);
    expect(auth.api.verifyApiKey).not.toHaveBeenCalled();
  });

  it("returns 401 when Better Auth rejects the key", async () => {
    resolve(auth.api.verifyApiKey, {
      valid: false,
      error: { code: "INVALID_API_KEY", message: "Invalid API key." },
      key: null,
    });

    const response = await request("Bearer nope");

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      ok: false,
      message: "Invalid API key",
    });
    expect(auth.api.verifyApiKey).toHaveBeenCalledWith({
      body: { key: "nope" },
    });
  });

  it("returns 429 when the key is rate limited", async () => {
    resolve(auth.api.verifyApiKey, {
      valid: false,
      error: { code: "RATE_LIMITED", message: "Rate limit exceeded." },
      key: null,
    });

    const response = await request("Bearer busy");

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      ok: false,
      message: "Too many requests",
    });
  });

  it("returns 401 for an organization that is neither a brand nor a creator", async () => {
    validKey("org_platform");
    resolve(db.organization.findUnique, { brand: null, creator: null });

    const response = await request("Bearer platform");

    expect(response.status).toBe(401);
  });

  it("sets the organization and kind for a brand key", async () => {
    validKey("org_brand");
    resolve(db.organization.findUnique, { brand: { id: "b1" }, creator: null });

    const response = await request("Bearer brand-key");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      organizationId: "org_brand",
      kind: "brand",
    });
    expect(db.organization.findUnique).toHaveBeenCalledWith({
      where: { id: "org_brand" },
      select: {
        brand: { select: { id: true } },
        creator: { select: { id: true } },
      },
    });
  });

  it("sets the creator kind for a creator key", async () => {
    validKey("org_creator");
    resolve(db.organization.findUnique, { brand: null, creator: { id: "c1" } });

    const response = await request("Bearer creator-key");

    expect(await response.json()).toEqual({
      organizationId: "org_creator",
      kind: "creator",
    });
  });
});
