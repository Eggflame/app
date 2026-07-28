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
  db: { platform: { findFirst: vi.fn(), update: vi.fn() } },
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminSavePlatformSettingsAction } from "@/features/platform/actions/admin-save-platform-settings";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const fullAddress = {
  line1: "Eggstraat 1",
  line2: "Unit 4",
  city: "Amsterdam",
  state: "NH",
  postalCode: "1011AB",
  country: "NL",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.platform.findFirst).mockResolvedValue({ id: "plat_9" } as never);
  vi.mocked(db.platform.update).mockResolvedValue({} as never);
});

describe("adminSavePlatformSettingsAction", () => {
  it("rejects an empty legal name at the schema boundary", async () => {
    const result = await adminSavePlatformSettingsAction({ legalName: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.platform.findFirst).not.toHaveBeenCalled();
  });

  it("rejects a malformed contact email", async () => {
    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      contactEmail: "not-an-email",
    });

    expect(result?.validationErrors).toBeDefined();
  });

  it("rejects a partially filled address before touching the DB", async () => {
    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: { line1: "Eggstraat 1" },
    });

    expect(result?.serverError).toBe(
      "Address is incomplete. Fill all required address fields or leave them all blank.",
    );
    expect(db.platform.findFirst).not.toHaveBeenCalled();
    expect(db.platform.update).not.toHaveBeenCalled();
  });

  it("treats a whitespace-only address as blank and stores null", async () => {
    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: { line1: "   ", city: "  " },
    });

    expect(result?.data).toEqual({ success: true });
    expect(db.platform.update).toHaveBeenCalledWith({
      where: { id: "plat_9" },
      data: expect.objectContaining({ address: null }),
    });
  });

  it("keeps a single-space required field as-is once any other field is filled", async () => {
    await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: { ...fullAddress, line1: " " },
    });

    expect(db.platform.update).toHaveBeenCalledWith({
      where: { id: "plat_9" },
      data: expect.objectContaining({
        address: expect.objectContaining({ line1: " " }),
      }),
    });
  });

  it("fails when no Platform row exists", async () => {
    vi.mocked(db.platform.findFirst).mockResolvedValue(null);

    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
    });

    expect(result?.serverError).toBe(
      "No Platform row exists. Run `pnpm script:migrate-admin-org-to-platform` first.",
    );
    expect(db.platform.update).not.toHaveBeenCalled();
  });

  it("saves a full settings payload with a normalized address", async () => {
    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      contactEmail: "legal@eggflame.com",
      address: fullAddress,
      taxId: "NL123456789B01",
      taxIdType: "eu_vat",
    });

    expect(result?.data).toEqual({ success: true });
    expect(db.platform.update).toHaveBeenCalledWith({
      where: { id: "plat_9" },
      data: {
        legalName: "Eggflame BV",
        contactEmail: "legal@eggflame.com",
        address: fullAddress,
        taxId: "NL123456789B01",
        taxIdType: "eu_vat",
      },
    });
  });

  it("nulls out omitted optional address fields", async () => {
    await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      address: {
        line1: "Eggstraat 1",
        city: "Amsterdam",
        postalCode: "1011AB",
        country: "NL",
      },
    });

    expect(db.platform.update).toHaveBeenCalledWith({
      where: { id: "plat_9" },
      data: expect.objectContaining({
        address: {
          line1: "Eggstraat 1",
          line2: null,
          city: "Amsterdam",
          state: null,
          postalCode: "1011AB",
          country: "NL",
        },
      }),
    });
  });

  it("coerces empty optional strings to null", async () => {
    await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
      contactEmail: "",
      taxId: "",
      taxIdType: "",
    });

    expect(db.platform.update).toHaveBeenCalledWith({
      where: { id: "plat_9" },
      data: {
        legalName: "Eggflame BV",
        contactEmail: null,
        address: null,
        taxId: null,
        taxIdType: null,
      },
    });
  });

  it("maps a DB update failure to a friendly error", async () => {
    vi.mocked(db.platform.update).mockRejectedValue(new Error("db down"));

    const result = await adminSavePlatformSettingsAction({
      legalName: "Eggflame BV",
    });

    expect(result?.serverError).toBe("Failed to save platform settings.");
    expect(logger.error).toHaveBeenCalled();
  });
});
