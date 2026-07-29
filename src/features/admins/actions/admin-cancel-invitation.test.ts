import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/auth", () => ({
  auth: { api: { cancelInvitation: vi.fn() } },
}));

import { adminCancelInvitationAction } from "@/features/admins/actions/admin-cancel-invitation";
import { auth } from "@/lib/auth";
import { resolve } from "@/test/helpers";

describe("adminCancelInvitationAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.cancelInvitation, {});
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
