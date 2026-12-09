import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      createUser: vi.fn(),
      createOrganization: vi.fn(),
      signInMagicLink: vi.fn(),
    },
  },
}));
vi.mock("@/features/admins/db", () => ({
  getOrganizationBySlug: vi.fn(async () => null),
}));
vi.mock("@/features/creators/db", () => ({ createCreator: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

import { adminAddCreatorAction } from "@/features/creators/actions/admin-add-creator";
import { createCreator } from "@/features/creators/db";
import { auth } from "@/lib/auth";
import { resolve } from "@/test/helpers";

const email = "jo@devletters.io";

describe("adminAddCreatorAction when Better Auth fails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(auth.api.createUser, { user: { id: "usr_1" } });
    resolve(auth.api.createOrganization, { id: "org_1" });
  });

  it("rethrows a createUser refusal that is not a duplicate", async () => {
    vi.mocked(auth.api.createUser).mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Password too weak" }),
    );

    await expect(adminAddCreatorAction({ email })).rejects.toThrow(
      "Password too weak",
    );
    expect(auth.api.createOrganization).not.toHaveBeenCalled();
  });

  it("fails without a creator when no organization comes back", async () => {
    resolve(auth.api.createOrganization, null);

    const result = await adminAddCreatorAction({ email });

    expect(result).toEqual({ serverError: "Failed to create organization" });
    expect(createCreator).not.toHaveBeenCalled();
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });
});
