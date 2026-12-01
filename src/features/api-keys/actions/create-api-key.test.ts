import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({
  auth: { api: { createApiKey: vi.fn() } },
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

import { createApiKeyAction } from "@/features/api-keys/actions/create-api-key";
import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

function signInAsBrandMember() {
  setActor({
    role: "user",
    user: { id: "usr_maya", email: "maya@acme.test", name: "Maya" },
    session: { activeOrganizationId: "org_brand" },
    platform: null,
  });
  resolve(db.brand.findFirst, {
    id: "brd_1",
    organizationId: "org_brand",
    organization: { id: "org_brand", name: "Acme" },
  });
}

function signInAsCreatorMember() {
  setActor({
    role: "user",
    user: { id: "usr_sam", email: "sam@example.com", name: "Sam" },
    session: { activeOrganizationId: "org_creator" },
    platform: null,
  });
  resolve(db.creator.findFirst, {
    id: "crt_1",
    organizationId: "org_creator",
    organization: { id: "org_creator", name: "Sam Studio" },
  });
}

describe("createApiKeyAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.findFirst, null);
    resolve(db.creator.findFirst, null);
    resolve(auth.api.createApiKey, { id: "key_1", key: "secret-value" });
  });

  it("creates a key for the member's brand and returns the secret once", async () => {
    signInAsBrandMember();

    const result = await createApiKeyAction({ name: "  Reporting job " });

    expect(result).toEqual({ data: { id: "key_1", key: "secret-value" } });
    expect(auth.api.createApiKey).toHaveBeenCalledWith({
      body: { name: "Reporting job", organizationId: "org_brand" },
      headers: expect.any(Headers),
    });
  });

  it("creates a key for the member's creator organization", async () => {
    signInAsCreatorMember();

    await createApiKeyAction({ name: "Payout sync" });

    expect(auth.api.createApiKey).toHaveBeenCalledWith({
      body: { name: "Payout sync", organizationId: "org_creator" },
      headers: expect.any(Headers),
    });
  });

  it("refuses admins", async () => {
    setActor({ role: "admin" });

    const result = await createApiKeyAction({ name: "Admin key" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.createApiKey).not.toHaveBeenCalled();
  });

  it("refuses users outside a brand or creator organization", async () => {
    setActor({
      role: "user",
      user: { id: "usr_stranger", email: "stranger@example.com", name: "Pat" },
      session: { activeOrganizationId: "org_other" },
      platform: null,
    });

    const result = await createApiKeyAction({ name: "Stranger key" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(auth.api.createApiKey).not.toHaveBeenCalled();
  });

  it("requires a name", async () => {
    signInAsBrandMember();

    const result = await createApiKeyAction({ name: "   " });

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.createApiKey).not.toHaveBeenCalled();
  });

  it("surfaces a Better Auth refusal", async () => {
    signInAsBrandMember();
    vi.mocked(auth.api.createApiKey).mockRejectedValue(
      new APIError("FORBIDDEN", { message: "Insufficient permissions" }),
    );

    const result = await createApiKeyAction({ name: "Reporting job" });

    expect(result).toEqual({ serverError: "Insufficient permissions" });
  });
});
