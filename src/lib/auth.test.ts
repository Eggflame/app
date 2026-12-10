import { describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";

vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");
vi.mock("@/lib/rate-limit", () => ({
  rateLimitStorage: {
    consume: vi.fn(async () => ({ allowed: true, retryAfter: null })),
  },
}));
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

describe("auth rate limit", () => {
  it("names only enabled paths that Better Auth serves in its custom rules", () => {
    const served = new Set(
      Object.values(auth.api).map((endpoint): unknown =>
        typeof endpoint === "function" && "path" in endpoint
          ? endpoint.path
          : undefined,
      ),
    );

    for (const path of auth.options.disabledPaths ?? []) served.delete(path);

    const ruleKeys = Object.keys(auth.options.rateLimit?.customRules ?? {});

    expect(ruleKeys.length).toBeGreaterThan(0);
    expect(ruleKeys.filter((path) => !served.has(path))).toEqual([]);
  });
});
