import { expect, test } from "@playwright/test";

test.describe("session guard over HTTP", () => {
  test("redirects anonymous requests to /login", async ({ request }) => {
    const response = await request.get("/admin/brands", { maxRedirects: 0 });

    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain("/login");
  });
});
