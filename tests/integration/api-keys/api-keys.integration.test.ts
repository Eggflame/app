import { describe, expect, it } from "vitest";
import { adminRevokeApiKeyAction } from "@/features/api-keys/actions/admin-revoke-api-key";
import { createApiKeyAction } from "@/features/api-keys/actions/create-api-key";
import { revokeApiKeyAction } from "@/features/api-keys/actions/revoke-api-key";
import { getOrganizationApiKeys } from "@/features/api-keys/db";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCreator } from "../../helpers/seed";
import { signInAsAdmin, signInAsMember } from "../members";

async function keysOf(organizationId: string) {
  return await prisma.apiKey.findMany({
    where: { referenceId: organizationId },
    select: { id: true, name: true },
  });
}

async function brandWithKey(name = "Reporting job") {
  const brand = await seedBrand();
  const member = await signInAsMember(brand.organizationId);
  const created = await createApiKeyAction({ name });
  const keyId = created?.data?.id;
  if (!keyId) throw new Error("No key was created");
  return { ...brand, member, keyId };
}

describe("createApiKeyAction", () => {
  it("creates a key for the member's brand and returns the secret once", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await createApiKeyAction({ name: "  Reporting job " });

    expect(result?.data?.key).toEqual(expect.any(String));
    expect(await keysOf(brand.organizationId)).toEqual([
      { id: result?.data?.id, name: "Reporting job" },
    ]);
    const stored = await prisma.apiKey.findUniqueOrThrow({
      where: { id: result?.data?.id },
    });
    expect(stored.key).not.toBe(result?.data?.key);
  });

  it("creates a key for the member's creator organization", async () => {
    const creator = await seedCreator();
    await signInAsMember(creator.organizationId);

    const result = await createApiKeyAction({ name: "Payout sync" });

    expect(await keysOf(creator.organizationId)).toEqual([
      { id: result?.data?.id, name: "Payout sync" },
    ]);
  });

  it("refuses admins", async () => {
    const result = await createApiKeyAction({ name: "Admin key" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await prisma.apiKey.count()).toBe(0);
  });

  it("refuses users outside a brand or creator organization", async () => {
    setActor({ role: "user" });

    const result = await createApiKeyAction({ name: "Stranger key" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await prisma.apiKey.count()).toBe(0);
  });

  it("requires a name", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await createApiKeyAction({ name: "   " });

    expect(result).toHaveProperty("validationErrors");
    expect(await prisma.apiKey.count()).toBe(0);
  });

  it("surfaces a Better Auth refusal", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId, "viewer");

    const result = await createApiKeyAction({ name: "Reporting job" });

    expect(result).toEqual({
      serverError:
        "You do not have permission to perform this action on organization API keys.",
    });
    expect(await prisma.apiKey.count()).toBe(0);
  });
});

describe("getOrganizationApiKeys", () => {
  it("lists only the organization's keys, newest first, without the secret", async () => {
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);
    const first = await createApiKeyAction({ name: "First" });
    const second = await createApiKeyAction({ name: "Second" });
    for (const [created, at] of [
      [first, 1_000],
      [second, 2_000],
    ] as const) {
      await prisma.apiKey.update({
        where: { id: created?.data?.id },
        data: { createdAt: new Date(at) },
      });
    }
    await brandWithKey("Other brand");

    const keys = await getOrganizationApiKeys(brand.organizationId);

    expect(keys.map((key) => key.id)).toEqual([
      second?.data?.id,
      first?.data?.id,
    ]);
    expect(Object.keys(keys[0]).sort()).toEqual([
      "createdAt",
      "id",
      "lastRequest",
      "name",
      "start",
    ]);
  });
});

describe("revokeApiKeyAction", () => {
  it("deletes the key of the member's organization", async () => {
    const brand = await brandWithKey();

    const result = await revokeApiKeyAction({ keyId: brand.keyId });

    expect(result).toEqual({ data: { success: true } });
    expect(await keysOf(brand.organizationId)).toEqual([]);
  });

  it("reports a key of another organization as not found and keeps it", async () => {
    const other = await brandWithKey();
    const brand = await seedBrand();
    await signInAsMember(brand.organizationId);

    const result = await revokeApiKeyAction({ keyId: other.keyId });

    expect(result).toEqual({ serverError: "API key not found" });
    expect(await keysOf(other.organizationId)).toHaveLength(1);
  });

  it("refuses admins", async () => {
    const brand = await brandWithKey();
    signInAsAdmin();

    const result = await revokeApiKeyAction({ keyId: brand.keyId });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await keysOf(brand.organizationId)).toHaveLength(1);
  });
});

describe("adminRevokeApiKeyAction", () => {
  it("deletes the key of the given organization", async () => {
    const brand = await brandWithKey();
    signInAsAdmin();

    const result = await adminRevokeApiKeyAction({
      organizationId: brand.organizationId,
      keyId: brand.keyId,
    });

    expect(result).toEqual({ data: { success: true } });
    expect(await keysOf(brand.organizationId)).toEqual([]);
  });

  it("reports a key outside the organization as not found and keeps it", async () => {
    const brand = await brandWithKey();
    const other = await seedBrand();
    signInAsAdmin();

    const result = await adminRevokeApiKeyAction({
      organizationId: other.organizationId,
      keyId: brand.keyId,
    });

    expect(result).toEqual({ serverError: "API key not found" });
    expect(await keysOf(brand.organizationId)).toHaveLength(1);
  });

  it("refuses non-admins", async () => {
    const brand = await brandWithKey();

    const result = await adminRevokeApiKeyAction({
      organizationId: brand.organizationId,
      keyId: brand.keyId,
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await keysOf(brand.organizationId)).toHaveLength(1);
  });
});
