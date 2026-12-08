import { chromium } from "@playwright/test";
import { PREVIEW_ADMIN_EMAIL } from "./preview-admin";

async function main() {
  const url = process.env.URL;
  const password = process.env.PREVIEW_ADMIN_PASSWORD;
  if (!url || !password) {
    throw new Error(
      "Usage: URL=… PREVIEW_ADMIN_PASSWORD=… tsx scripts/preview-sign-in.ts",
    );
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`${url}/login`);
    await page.getByLabel("Email").fill(PREVIEW_ADMIN_EMAIL);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.waitForURL((current) => current.pathname !== "/login", {
      timeout: 30_000,
    });
    console.log(
      `Signed in through the login form; landed on ${new URL(page.url()).pathname}.`,
    );
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
