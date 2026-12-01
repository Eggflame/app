import { expect, test } from "@playwright/test";
import {
  bearer,
  createApiKey,
  impersonate,
  requestApiKey,
  revokeApiKey,
} from "../helpers/api-keys";
import { adminSession, type SessionCookie } from "../helpers/auth";
import { prisma } from "../helpers/db";
import { seedBrand, seedOrganizationMember } from "../helpers/seed";
import { sandboxEnv } from "../setup/sandbox";

let adminCookies: SessionCookie[];
let ownerCookies: SessionCookie[];
let organizationId: string;

test.beforeAll(async () => {
  adminCookies = await adminSession();
  const brand = await seedBrand();
  organizationId = brand.organizationId;
  const owner = await seedOrganizationMember(organizationId, "owner");
  ownerCookies = await impersonate(adminCookies, owner.userId);
});

test.describe("API key authentication", () => {
  test("rejects an unknown key", async ({ request }) => {
    const response = await request.get("/api/v0/campaigns", {
      headers: bearer("not-a-real-key"),
    });

    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({
      ok: false,
      message: "Invalid API key",
    });
  });

  test("stores the key hashed, without expiry, and records its last use", async ({
    request,
  }) => {
    const { id, key } = await createApiKey(ownerCookies, organizationId);

    const response = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(response.status()).toBe(200);

    const stored = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(stored.key).not.toBe(key);
    expect(stored.referenceId).toBe(organizationId);
    expect(stored.expiresAt).toBeNull();
    expect(stored.lastRequest).not.toBeNull();
  });

  test("rejects a revoked key", async ({ request }) => {
    const { id, key } = await createApiKey(ownerCookies, organizationId);
    const before = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(before.status()).toBe(200);

    const revoke = await revokeApiKey(ownerCookies, id);
    expect(revoke.status).toBe(200);

    const after = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(after.status()).toBe(401);
  });

  test("rejects a key for the platform organization", async ({ request }) => {
    const platform = await prisma.platform.findFirstOrThrow();
    const { key } = await createApiKey(adminCookies, platform.organizationId);

    const response = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });

    expect(response.status()).toBe(401);
  });

  test("answers 429 in the envelope after the rate limit", async ({
    request,
  }) => {
    const limit = Number(sandboxEnv.API_KEY_RATE_LIMIT_MAX);
    const { key } = await createApiKey(ownerCookies, organizationId);

    for (let call = 0; call < limit; call += 1) {
      const response = await request.get("/api/v0/campaigns", {
        headers: bearer(key),
      });
      expect(response.status()).toBe(200);
    }

    const limited = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(limited.status()).toBe(429);
    expect(await limited.json()).toEqual({
      ok: false,
      message: "Too many requests",
    });
  });
});

test.describe("API key management", () => {
  for (const role of ["admin", "member"] as const) {
    test(`an organization ${role} creates and revokes a key`, async ({
      request,
    }) => {
      const member = await seedOrganizationMember(organizationId, role);
      const memberCookies = await impersonate(adminCookies, member.userId);

      const { id, key } = await createApiKey(memberCookies, organizationId);
      const before = await request.get("/api/v0/campaigns", {
        headers: bearer(key),
      });
      expect(before.status()).toBe(200);

      const revoke = await revokeApiKey(memberCookies, id);
      expect(revoke.status).toBe(200);

      const after = await request.get("/api/v0/campaigns", {
        headers: bearer(key),
      });
      expect(after.status()).toBe(401);
    });
  }

  test("a member of another organization cannot create or revoke a key", async ({
    request,
  }) => {
    const other = await seedBrand();
    const outsider = await seedOrganizationMember(
      other.organizationId,
      "owner",
    );
    const outsiderCookies = await impersonate(adminCookies, outsider.userId);
    const keysBefore = await prisma.apiKey.count({
      where: { referenceId: organizationId },
    });

    const create = await requestApiKey(outsiderCookies, organizationId);
    expect(create.status).toBe(403);
    expect(
      await prisma.apiKey.count({ where: { referenceId: organizationId } }),
    ).toBe(keysBefore);

    const { id, key } = await createApiKey(ownerCookies, organizationId);
    const revoke = await revokeApiKey(outsiderCookies, id);
    expect(revoke.status).toBe(403);

    const response = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(response.status()).toBe(200);
  });
});
