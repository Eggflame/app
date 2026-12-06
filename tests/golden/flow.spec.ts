import { rename } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { expectToast } from "../helpers/ui";
import { openContext, readDemo, visit } from "../sandbox/browser";

test("main admin flow", async ({ browser }, testInfo) => {
  const demo = await readDemo();
  const context = await openContext(browser, demo, {
    persona: "admin",
    viewport: "desktop",
    theme: "light",
    recordTo: testInfo.outputDir,
  });
  const page = await context.newPage();

  await visit(page, "/admin");
  await page.getByRole("link", { name: "Campaigns" }).first().click();
  await page.getByText("Acme Launch").first().click();
  await expect(
    page.getByRole("heading", { name: "Acme Launch" }),
  ).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: "Sandbox Creator" })
    .getByRole("button", { name: "Approve", exact: true })
    .click();
  await expectToast(page, "Approved Sandbox Creator's deliverable");
  await page.getByRole("tab", { name: /Payouts/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText("Sandbox Creator");

  await context.close();
  const video = await page.video()?.path();
  if (video) await rename(video, testInfo.outputPath("flow.webm"));
});
