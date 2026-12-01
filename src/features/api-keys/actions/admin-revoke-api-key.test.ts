import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { adminRevokeApiKeyAction } from "@/features/api-keys/actions/admin-revoke-api-key";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

describe("adminRevokeApiKeyAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.apiKey.deleteMany, { count: 1 });
  });

  it("deletes the key of the given organization", async () => {
    const result = await adminRevokeApiKeyAction({
      organizationId: "org_brand",
      keyId: "key_1",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.apiKey.deleteMany).toHaveBeenCalledWith({
      where: { id: "key_1", referenceId: "org_brand" },
    });
  });

  it("reports a key outside the organization as not found", async () => {
    resolve(db.apiKey.deleteMany, { count: 0 });

    const result = await adminRevokeApiKeyAction({
      organizationId: "org_brand",
      keyId: "key_other",
    });

    expect(result).toEqual({ serverError: "API key not found" });
  });

  it("refuses non-admins", async () => {
    setActor({ role: "user" });

    const result = await adminRevokeApiKeyAction({
      organizationId: "org_brand",
      keyId: "key_1",
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.apiKey.deleteMany).not.toHaveBeenCalled();
  });
});
