import { readFileSync } from "node:fs";
import path from "node:path";
import { test as base, type Page } from "@playwright/test";

type SeedData = {
  apiKey: string;
  readOnlyApiKey: string;
  brandOrgId: string;
};

function getSeedData(): SeedData {
  const seedDataPath = path.join(__dirname, ".auth", "seed-data.json");
  return JSON.parse(readFileSync(seedDataPath, "utf-8"));
}

export const test = base.extend<{
  adminPage: Page;
  brandPage: Page;
  creatorPage: Page;
  onboardingBrandPage: Page;
  onboardingCreatorPage: Page;
  seedData: SeedData;
}>({
  adminPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: path.join(__dirname, ".auth", "admin.json"),
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
  brandPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: path.join(__dirname, ".auth", "brand.json"),
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
  creatorPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: path.join(__dirname, ".auth", "creator.json"),
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
  onboardingBrandPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: path.join(__dirname, ".auth", "onboarding-brand.json"),
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
  onboardingCreatorPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: path.join(__dirname, ".auth", "onboarding-creator.json"),
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture API requires destructured first arg
  seedData: async ({}, use) => {
    await use(getSeedData());
  },
});

export { expect } from "@playwright/test";
