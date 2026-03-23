import { expect, test } from "../fixtures";

test.describe("Brand onboarding flow", () => {
  test("step label 'Security' is disabled", async ({ onboardingBrandPage }) => {
    await onboardingBrandPage.goto("/onboarding");

    // User has password so starts at step 1 (Billing)
    await expect(onboardingBrandPage.locator("h1")).toHaveText("Billing");
    await expect(
      onboardingBrandPage.getByText("Step 2 of 3"),
    ).toBeVisible();

    const securityLabel = onboardingBrandPage.getByRole("button", {
      name: /Security/,
    });
    await expect(securityLabel).toBeDisabled();
  });

  test("full onboarding flow: billing → completed → dashboard", async ({
    onboardingBrandPage,
  }) => {
    await onboardingBrandPage.goto("/onboarding");

    // Fill billing form
    await onboardingBrandPage
      .locator('input[placeholder="123 Main Street"]')
      .fill("100 Test Ave");
    await onboardingBrandPage
      .locator('input[placeholder="New York"]')
      .fill("Test City");
    await onboardingBrandPage
      .locator('input[placeholder="10001"]')
      .fill("12345");
    await onboardingBrandPage
      .locator('input[placeholder="US"]')
      .fill("US");
    await onboardingBrandPage
      .locator('input[placeholder="Tax ID"]')
      .fill("123456789");

    // Submit
    await onboardingBrandPage.getByRole("button", { name: "Continue" }).click();

    // Should advance to Completed step
    await expect(
      onboardingBrandPage.getByText("You're All Set!"),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      onboardingBrandPage.getByText("Step 3 of 3"),
    ).toBeVisible();

    // Test back navigation from Completed
    await onboardingBrandPage.getByRole("button", { name: "Back" }).click();
    await expect(
      onboardingBrandPage.getByText("Billing Information"),
    ).toBeVisible();

    // Go forward again via Continue (no changes so skips server action)
    await onboardingBrandPage
      .getByRole("button", { name: "Continue" })
      .click();
    await expect(
      onboardingBrandPage.getByText("You're All Set!"),
    ).toBeVisible({ timeout: 15_000 });

    // Complete onboarding
    await onboardingBrandPage
      .getByRole("button", { name: "Go to Dashboard" })
      .click();

    // Should redirect to dashboard
    await expect(onboardingBrandPage).toHaveURL(/\/dashboard/, {
      timeout: 15_000,
    });
  });

  test("completed user visiting /onboarding is redirected to /dashboard", async ({
    brandPage,
  }) => {
    await brandPage.goto("/onboarding");

    await expect(brandPage).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  });
});
