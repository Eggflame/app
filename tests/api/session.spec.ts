import { expect, test } from "@playwright/test";
import { cookieHeader, signInAsAdmin } from "../helpers/auth";

test.describe("session guard over HTTP", () => {
  test("redirects anonymous requests to /login", async ({ request }) => {
    const response = await request.get("/admin/brands", { maxRedirects: 0 });

    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain("/login");
  });

  test("serves admin pages to a signed-in session", async ({ request }) => {
    const cookies = await signInAsAdmin();

    const response = await request.get("/admin/brands", {
      headers: { cookie: cookieHeader(cookies) },
      maxRedirects: 0,
    });

    expect(response.status()).toBe(200);
  });
});
