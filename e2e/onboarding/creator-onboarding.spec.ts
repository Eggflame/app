import { expect, test } from "../fixtures";

test.describe("Creator onboarding flow", () => {
  test("sees Identity step on /onboarding", async ({
    onboardingCreatorPage,
  }) => {
    await onboardingCreatorPage.goto("/onboarding");

    // User has password so starts at step 1 (Identity)
    await expect(onboardingCreatorPage.locator("h1")).toHaveText("Identity");
    await expect(onboardingCreatorPage.getByText("Step 2 of 5")).toBeVisible();
  });

  test("future step labels are disabled from Identity step", async ({
    onboardingCreatorPage,
  }) => {
    await onboardingCreatorPage.goto("/onboarding");

    const portfolioLabel = onboardingCreatorPage.getByRole("button", {
      name: /Portfolio/,
    });
    const payoutLabel = onboardingCreatorPage.getByRole("button", {
      name: /Payout/,
    });
    const completedLabel = onboardingCreatorPage.getByRole("button", {
      name: /Completed/,
    });

    await expect(portfolioLabel).toBeDisabled();
    await expect(payoutLabel).toBeDisabled();
    await expect(completedLabel).toBeDisabled();
  });

  test("full flow: identity → portfolio → back navigation → channels → payout → completed → dashboard", async ({
    onboardingCreatorPage,
  }) => {
    await onboardingCreatorPage.goto("/onboarding");

    // === Step 1: Identity ===
    await expect(onboardingCreatorPage.locator("h1")).toHaveText("Identity");

    // Select creative niche
    await onboardingCreatorPage.locator("#niche").click();
    await onboardingCreatorPage
      .getByRole("option", { name: "Software Engineering" })
      .click();

    // Fill bio
    await onboardingCreatorPage.locator("#bio").fill("Test creator bio");

    // Fill website
    await onboardingCreatorPage.locator("#websiteUrl").fill("https://test.com");

    // Submit
    await onboardingCreatorPage
      .getByRole("button", { name: "Continue" })
      .click();

    // === Step 2: Portfolio ===
    await expect(onboardingCreatorPage.getByText("Channels")).toBeVisible({
      timeout: 15_000,
    });
    await expect(onboardingCreatorPage.getByText("Step 3 of 5")).toBeVisible();

    // Test back navigation from Portfolio
    await onboardingCreatorPage.getByRole("button", { name: "Back" }).click();

    // Should see Identity form with saved data
    await expect(onboardingCreatorPage.locator("h1")).toHaveText("Identity");
    await expect(onboardingCreatorPage.locator("#bio")).toHaveValue(
      "Test creator bio",
    );

    // Go forward again via Continue (no changes so skips server action)
    await onboardingCreatorPage
      .getByRole("button", { name: "Continue" })
      .click();
    await expect(onboardingCreatorPage.getByText("Channels")).toBeVisible({
      timeout: 15_000,
    });

    // Fill Instagram username
    await onboardingCreatorPage
      .locator('input[placeholder="Enter handle"]')
      .first()
      .fill("@testcreator");

    // Fill Instagram URL
    await onboardingCreatorPage
      .locator('input[placeholder="https://instagram.com/..."]')
      .fill("https://instagram.com/testcreator");

    // Submit
    await onboardingCreatorPage
      .getByRole("button", { name: "Continue" })
      .click();

    // === Step 3: Payout Setup ===
    await expect(
      onboardingCreatorPage.getByRole("heading", { name: "Payout Setup" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      onboardingCreatorPage.getByRole("button", {
        name: "Start Payout Setup",
      }),
    ).toBeVisible();

    // Navigate fresh to recalculate server state.
    // With stripe-mock returning details_submitted=true,
    // and identity + channels saved, initialStep should be 4 (Completed).
    await onboardingCreatorPage.goto("/onboarding");

    // === Step 4: Completed ===
    await expect(
      onboardingCreatorPage.getByText("You're All Set!"),
    ).toBeVisible({ timeout: 15_000 });
    await expect(onboardingCreatorPage.getByText("Step 5 of 5")).toBeVisible();

    // Click Go to Dashboard — this tests Bug 1 fix
    await onboardingCreatorPage
      .getByRole("button", { name: "Go to Dashboard" })
      .click();

    // Should redirect to dashboard
    await expect(onboardingCreatorPage).toHaveURL(/\/dashboard/, {
      timeout: 15_000,
    });
  });
});
