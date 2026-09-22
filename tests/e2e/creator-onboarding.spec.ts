import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import {
  setPasswordFromInvitation,
  stubStripeHostedPages,
} from "../helpers/creator-onboarding";
import { prisma } from "../helpers/db";
import { uniqueSuffix } from "../helpers/seed";
import { addCreatorByEmail, selectComboboxOption, settle } from "../helpers/ui";

async function fillProfile(
  creatorPage: Page,
  wizard: Locator,
  creatorName: string,
) {
  await settle(async () => {
    await wizard.getByLabel("Creator name").fill(creatorName);
    await expect(wizard.getByLabel("Creator name")).toHaveValue(creatorName, {
      timeout: 1_000,
    });
  });
  await wizard.getByLabel("Your name").fill("Sam Rivera");
  await selectComboboxOption(
    creatorPage,
    "Choose a country",
    "Germany",
    /Germany/,
    wizard,
  );
}

test.describe("creator onboarding", () => {
  test("an invited creator completes the wizard and lands on Home", async ({
    page,
    browser,
  }) => {
    const suffix = uniqueSuffix();
    const email = `creator-onboarding-${suffix}@example.com`;
    const creatorName = `Sam Streams ${suffix}`;
    const organizationId = await addCreatorByEmail(page, email);

    const { context, creatorPage } = await setPasswordFromInvitation(
      browser,
      email,
    );
    await expect(creatorPage).toHaveURL(/\/creator\/onboarding$/, {
      timeout: 15_000,
    });

    const wizard = creatorPage.getByRole("main");
    await expect(
      wizard.getByRole("heading", { name: "Tell us who you are" }),
    ).toBeVisible();
    await expect(creatorPage.getByText("1 / 3")).toBeVisible();
    const continueButton = wizard.getByRole("button", { name: "Continue" });
    await expect(continueButton).toBeDisabled();

    await settle(async () => {
      await wizard.getByLabel("Creator name").fill("Sam");
      await wizard.getByLabel("Creator name").fill("");
      await wizard.getByLabel("Your name").focus();
      await expect(
        wizard.getByText("Enter the name brands know you by"),
      ).toBeVisible({ timeout: 1_000 });
    });

    await fillProfile(creatorPage, wizard, creatorName);
    await expect(
      wizard.getByText("Enter the name brands know you by"),
    ).toHaveCount(0);
    await continueButton.click();

    await expect(
      wizard.getByRole("heading", { name: "Where do you publish?" }),
    ).toBeVisible();
    await expect(creatorPage.getByText("2 / 3")).toBeVisible();
    const handles = wizard.getByLabel("Handle or URL");
    const removeButtons = wizard.getByRole("button", {
      name: "Remove channel",
    });
    await expect(handles).toHaveCount(1);
    await expect(removeButtons).toHaveCount(0);

    await wizard.getByRole("button", { name: "Add channel" }).click();
    await expect(handles).toHaveCount(2);
    await expect(removeButtons).toHaveCount(2);
    await removeButtons.nth(1).click();
    await expect(handles).toHaveCount(1);
    await expect(removeButtons).toHaveCount(0);

    await wizard.getByRole("button", { name: "Back" }).click();
    await expect(wizard.getByLabel("Creator name")).toHaveValue(creatorName);
    await expect(wizard.getByLabel("Your name")).toHaveValue("Sam Rivera");
    await expect(wizard.getByPlaceholder("Choose a country")).toHaveValue(
      /Germany/,
    );
    await continueButton.click();

    await handles.fill(`https://youtube.com/@samstreams${suffix}`);
    await handles.blur();
    await expect(handles).toHaveValue(`@samstreams${suffix}`);
    await continueButton.click();

    await expect(
      wizard.getByRole("heading", { name: "Set up payouts" }),
    ).toBeVisible();
    await expect(creatorPage.getByText("3 / 3")).toBeVisible();

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      include: { creator: { include: { channels: true } } },
    });
    expect(organization.name).toBe(creatorName);
    expect(organization.creator?.taxCountry).toBe("DE");
    expect(organization.creator?.channels).toMatchObject([
      { platform: "youtube", handle: `@samstreams${suffix}` },
    ]);

    await wizard.getByRole("link", { name: "Do this later" }).click();
    await expect(creatorPage).toHaveURL(/\/creator$/);
    await expect(
      creatorPage
        .getByRole("main")
        .getByRole("heading", { name: "Welcome back, Sam" }),
    ).toBeVisible();

    await creatorPage.goto("/creator/onboarding");
    await expect(creatorPage).toHaveURL(/\/creator$/);

    await context.close();
  });

  test("connecting Stripe from the wizard opens the hosted onboarding", async ({
    page,
    browser,
  }) => {
    const suffix = uniqueSuffix();
    const email = `creator-onboarding-stripe-${suffix}@example.com`;
    const organizationId = await addCreatorByEmail(page, email);

    const { context, creatorPage } = await setPasswordFromInvitation(
      browser,
      email,
    );
    await stubStripeHostedPages(creatorPage);
    await expect(creatorPage).toHaveURL(/\/creator\/onboarding$/, {
      timeout: 15_000,
    });

    const wizard = creatorPage.getByRole("main");
    await fillProfile(creatorPage, wizard, `Sam Streams ${suffix}`);
    await wizard.getByRole("button", { name: "Continue" }).click();
    await wizard.getByLabel("Handle or URL").fill(`samstreams${suffix}`);
    await wizard.getByRole("button", { name: "Continue" }).click();

    await wizard.getByRole("button", { name: "Connect with Stripe" }).click();
    await creatorPage.waitForURL(/^https:\/\/fake\.stripe\.local\/setup\/e\//);

    const creator = await prisma.creator.findUniqueOrThrow({
      where: { organizationId },
    });
    expect(creator.stripeAccountId).toBeTruthy();
    expect(creatorPage.url()).toBe(
      `https://fake.stripe.local/setup/e/${creator.stripeAccountId}`,
    );

    await context.close();
  });
});
