import { expect, test } from "../fixtures";
import { bearer, seedOrganizationApiKey } from "../helpers/api-keys";
import { brandUserContext, seedBrandUser } from "../helpers/brand-app";
import { seedBrand, seedCreator, uniqueSuffix } from "../helpers/seed";
import { expectToast, tabPanel } from "../helpers/ui";

test.describe("API key management", () => {
  test("a brand member creates a key, sees it once, uses it and revokes it", async ({
    browser,
    request,
  }) => {
    const brand = await seedBrand();
    const member = await seedBrandUser(brand.organizationId, "member");
    const keyName = `Reporting ${uniqueSuffix()}`;

    const context = await brandUserContext(browser, member.email);
    const page = await context.newPage();
    await page.goto("/brand/settings");

    const main = page.getByRole("main");
    await main.getByLabel("Key name").fill(keyName);
    await main.getByRole("button", { name: "Create key" }).click();

    const secret = await main.getByTestId("new-api-key").textContent();
    expect(secret).toBeTruthy();
    const key = secret ?? "";

    const row = main.getByRole("listitem").filter({ hasText: keyName });
    await expect(row).toContainText(key.slice(0, 6));
    await expect(row).toContainText("Never used");

    const allowed = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(allowed.status()).toBe(200);

    await main.getByRole("button", { name: "Done" }).click();
    await expect(main.getByTestId("new-api-key")).toHaveCount(0);

    await page.reload();
    await expect(row).toContainText("Last used");
    await expect(page.getByText(key)).toHaveCount(0);

    await row.getByRole("button", { name: `Revoke ${keyName}` }).click();
    await expectToast(page, "API key revoked");
    await expect(row).toHaveCount(0);

    const revoked = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(revoked.status()).toBe(401);

    await context.close();
  });

  test("an admin sees and revokes a creator's key on its admin page", async ({
    page,
    request,
    adminCookies,
  }) => {
    const creator = await seedCreator();
    const key = await seedOrganizationApiKey(
      adminCookies,
      creator.organizationId,
    );

    await page.goto(`/admin/creators/${creator.organizationId}`);

    const overview = tabPanel(page, "overview");
    const row = overview
      .getByRole("listitem")
      .filter({ hasText: key.slice(0, 6) });
    await expect(row).toBeVisible();
    await expect(
      overview.getByRole("button", { name: /create key/i }),
    ).toHaveCount(0);

    await row.getByRole("button", { name: /^Revoke/ }).click();
    await expectToast(page, "API key revoked");
    await expect(row).toHaveCount(0);

    const revoked = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(revoked.status()).toBe(401);
  });
});
