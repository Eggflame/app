import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

import { adminUpdateCreatorSettingsAction } from "@/features/creators/actions/admin-update-creator-settings";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

describe("adminUpdateCreatorSettingsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.creator.findUnique, {
      id: "crt_1",
      organizationId: "org_1",
      stripeAccountId: null,
    });
    resolve(db.creator.update, {});
  });

  it("rejects an unknown creator", async () => {
    resolve(db.creator.findUnique, null);

    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_missing",
      payoutMode: "auto",
    });

    expect(result).toEqual({ serverError: "Creator not found" });
    expect(db.creator.update).not.toHaveBeenCalled();
  });

  it("resolves the creator by organization id", async () => {
    await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode: "manual",
    });

    expect(db.creator.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_1" },
    });
  });

  it.each(["auto", "manual"] as const)(
    "writes the %s payout mode against the creator id",
    async (payoutMode) => {
      const result = await adminUpdateCreatorSettingsAction({
        organizationId: "org_1",
        payoutMode,
      });

      expect(result).toEqual({ data: { success: true } });
      expect(db.creator.update).toHaveBeenCalledWith({
        where: { id: "crt_1" },
        data: { payoutMode },
      });
    },
  );

  it("rejects an unsupported payout mode", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode: "instant" as never,
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a missing organization id", async () => {
    const result = await adminUpdateCreatorSettingsAction({
      payoutMode: "auto",
    } as never);

    expect(result).toHaveProperty("validationErrors");
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });

  it("rejects non-admin actors", async () => {
    setActor({ role: "user" });

    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode: "auto",
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.creator.findUnique).not.toHaveBeenCalled();
  });
});
