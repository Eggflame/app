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
  auth: { api: { cancelInvitation: vi.fn() } },
}));

import { adminCancelInvitationAction } from "@/features/admins/actions/admin-cancel-invitation";
import { auth } from "@/lib/auth";

describe("adminCancelInvitationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.cancelInvitation).mockResolvedValue({} as never);
  });

  it("cancels the invitation with an empty headers object instead of the request headers", async () => {
    const result = await adminCancelInvitationAction({
      invitationId: "invite_1",
    });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.cancelInvitation).toHaveBeenCalledWith({
      body: { invitationId: "invite_1" },
      headers: {},
    });
  });

  it("rejects a missing invitation id at the schema boundary", async () => {
    const result = await adminCancelInvitationAction({} as never);

    expect(result).toHaveProperty("validationErrors");
    expect(auth.api.cancelInvitation).not.toHaveBeenCalled();
  });

  it("accepts an empty invitation id and forwards it to Better Auth", async () => {
    const result = await adminCancelInvitationAction({ invitationId: "" });

    expect(result).toEqual({ data: { success: true } });
    expect(auth.api.cancelInvitation).toHaveBeenCalledWith({
      body: { invitationId: "" },
      headers: {},
    });
  });

  it("lets a Better Auth APIError escape unmapped", async () => {
    vi.mocked(auth.api.cancelInvitation).mockRejectedValue(
      new APIError("NOT_FOUND", { message: "Invitation not found" }),
    );

    await expect(
      adminCancelInvitationAction({ invitationId: "invite_x" }),
    ).rejects.toBeInstanceOf(APIError);
  });
});
