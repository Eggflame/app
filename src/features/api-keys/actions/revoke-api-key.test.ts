import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import { revokeApiKeyAction } from "@/features/api-keys/actions/revoke-api-key";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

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

describe("revokeApiKeyAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.brand.findFirst, null);
    resolve(db.creator.findFirst, null);
    resolve(db.apiKey.deleteMany, { count: 1 });
  });

  it("deletes the key only within the member's organization", async () => {
    signInAsCreatorMember();

    const result = await revokeApiKeyAction({ keyId: "key_1" });

    expect(result).toEqual({ data: { success: true } });
    expect(db.apiKey.deleteMany).toHaveBeenCalledWith({
      where: { id: "key_1", referenceId: "org_creator" },
    });
  });

  it("reports a key of another organization as not found", async () => {
    signInAsCreatorMember();
    resolve(db.apiKey.deleteMany, { count: 0 });

    const result = await revokeApiKeyAction({ keyId: "key_other" });

    expect(result).toEqual({ serverError: "API key not found" });
  });

  it("refuses admins", async () => {
    setActor({ role: "admin" });

    const result = await revokeApiKeyAction({ keyId: "key_1" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.apiKey.deleteMany).not.toHaveBeenCalled();
  });
});
