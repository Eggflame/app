import { APIError } from "better-auth/api";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({ auth: { api: { updateUser: vi.fn() } } }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

import { updateAccountNameAction } from "@/features/account/actions/update-name";
import { auth } from "@/lib/auth";

describe("updateAccountNameAction when Better Auth fails", () => {
  it("surfaces a Better Auth refusal", async () => {
    vi.mocked(auth.api.updateUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Update blocked" }),
    );

    const result = await updateAccountNameAction({ name: "Maya" });

    expect(result).toEqual({ serverError: "Update blocked" });
  });

  it("masks an unknown error", async () => {
    vi.mocked(auth.api.updateUser).mockRejectedValue(new Error("db down"));

    const result = await updateAccountNameAction({ name: "Maya" });

    expect(result).toEqual({ serverError: "Could not save your name" });
  });
});
