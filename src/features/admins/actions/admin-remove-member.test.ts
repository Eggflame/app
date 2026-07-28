import { APIError } from "better-auth/api";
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

vi.mock("@/lib/auth", () => ({
  auth: { api: { removeMember: vi.fn() } },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ cookie: "session=1" })),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminRemoveMemberAction } from "@/features/admins/actions/admin-remove-member";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

describe("adminRemoveMemberAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.removeMember).mockResolvedValue({} as never);
  });

  it("removes the member, passing the member id as memberIdOrEmail", async () => {
    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
      memberId: "mbr_1",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.removeMember).toHaveBeenCalledWith({
      body: { organizationId: "org_1", memberIdOrEmail: "mbr_1" },
      headers: expect.any(Headers),
    });
  });

  it("surfaces a raw Better Auth APIError message to the caller", async () => {
    vi.mocked(auth.api.removeMember).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Cannot remove the only owner" }),
    );

    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
      memberId: "mbr_1",
    });

    expect(result?.serverError).toBe("Cannot remove the only owner");
    expect(logger.error).toHaveBeenCalled();
  });

  it("hides an unknown error behind a generic message", async () => {
    vi.mocked(auth.api.removeMember).mockRejectedValue(new Error("db down"));

    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
      memberId: "mbr_1",
    });

    expect(result?.serverError).toBe("Failed to remove member");
    expect(logger.error).toHaveBeenCalled();
  });

  it("rejects a missing member id at the schema boundary", async () => {
    const result = await adminRemoveMemberAction({
      organizationId: "org_1",
    } as never);

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.removeMember).not.toHaveBeenCalled();
  });
});
