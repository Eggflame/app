import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/prisma", () => ({
  db: { creator: { findUnique: vi.fn(), update: vi.fn() } },
}));

import { adminUpdateCreatorSettingsAction } from "@/features/creators/actions/admin-update-creator-settings";
import { db } from "@/lib/prisma";

describe("adminUpdateCreatorSettingsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.creator.findUnique).mockResolvedValue({
      id: "crt_1",
      organizationId: "org_1",
    } as never);
    vi.mocked(db.creator.update).mockResolvedValue({} as never);
  });

  it("rejects an unknown creator", async () => {
    vi.mocked(db.creator.findUnique).mockResolvedValue(null);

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

  it.each([
    "auto",
    "manual",
  ] as const)("writes the %s payout mode against the creator id", async (payoutMode) => {
    const result = await adminUpdateCreatorSettingsAction({
      organizationId: "org_1",
      payoutMode,
    });

    expect(result).toEqual({ data: { success: true } });
    expect(db.creator.update).toHaveBeenCalledWith({
      where: { id: "crt_1" },
      data: { payoutMode },
    });
  });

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
});
