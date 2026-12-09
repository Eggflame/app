import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/features/platform/db", () => ({
  getPlatform: vi.fn(async () => ({ id: "plat_1" })),
  updatePlatform: vi.fn(async () => {
    throw new Error("db down");
  }),
}));

import { adminSavePlatformSettingsAction } from "@/features/platform/actions/admin-save-platform-settings";

describe("adminSavePlatformSettingsAction when the database fails", () => {
  it("returns a friendly error", async () => {
    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
    });

    expect(result).toEqual({
      serverError: "Failed to save platform settings.",
    });
  });
});
