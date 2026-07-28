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
  db: { organization: { findUnique: vi.fn(), update: vi.fn() } },
}));

import { adminUpdateOrganizationAction } from "@/features/admins/actions/admin-update-organization";
import { db } from "@/lib/prisma";

describe("adminUpdateOrganizationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.organization.findUnique).mockResolvedValue({
      id: "org_1",
      name: "Old Name",
    } as never);
    vi.mocked(db.organization.update).mockResolvedValue({
      id: "org_1",
      name: "New Name",
    } as never);
  });

  it("rejects a name shorter than 2 characters at the schema boundary", async () => {
    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "A",
    });

    expect(result).toHaveProperty("validationErrors");
    expect(db.organization.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown organization", async () => {
    vi.mocked(db.organization.findUnique).mockResolvedValue(null);

    const result = await adminUpdateOrganizationAction({
      id: "org_x",
      name: "New Name",
    });

    expect(result?.serverError).toBe("Organization not found");
    expect(db.organization.update).not.toHaveBeenCalled();
  });

  it("updates only the name and returns the updated row", async () => {
    const result = await adminUpdateOrganizationAction({
      id: "org_1",
      name: "New Name",
    });

    expect(result).toEqual({ data: { id: "org_1", name: "New Name" } });
    expect(db.organization.update).toHaveBeenCalledWith({
      where: { id: "org_1" },
      data: { name: "New Name" },
    });
  });

  it("lets a database failure escape unmapped", async () => {
    vi.mocked(db.organization.update).mockRejectedValue(
      new Error("write conflict"),
    );

    await expect(
      adminUpdateOrganizationAction({ id: "org_1", name: "New Name" }),
    ).rejects.toThrow("write conflict");
  });
});
