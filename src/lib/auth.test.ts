import { describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";

vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/lib/email", () => ({ email: { send: vi.fn() } }));

const post = (path: string, body: object) =>
  auth.handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

describe("auth HTTP surface", () => {
  it("refuses email sign-up", async () => {
    const response = await post("/sign-up/email", {
      email: "new@brand.test",
      password: "password1234",
      name: "New",
    });

    expect(await response.json()).toMatchObject({
      code: "EMAIL_PASSWORD_SIGN_UP_DISABLED",
    });
  });

  it.each([
    "/organization/delete",
    "/organization/update",
    "/organization/invite-member",
    "/organization/update-member-role",
    "/organization/remove-member",
    "/organization/leave",
    "/admin/update-user",
  ])("does not serve %s", async (path) => {
    const response = await post(path, { organizationId: "org_1" });

    expect(response.status).toBe(404);
  });
});
