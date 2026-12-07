import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { seedBrand } from "../helpers/seed";
import { selectComboboxOption } from "../helpers/ui";

type Control = [role: "textbox" | "combobox" | "spinbutton", name: string];

async function expectNamed(page: Page, controls: Control[]): Promise<void> {
  const main = page.getByRole("main");
  for (const [role, name] of controls) {
    await expect(main.getByRole(role, { name, exact: true })).toBeVisible();
  }
}

test.describe("form controls are named by their labels", () => {
  test("new brand", async ({ page }) => {
    await page.goto("/admin/brands/new");
    await expectNamed(page, [
      ["textbox", "Tax ID"],
      ["combobox", "Tax ID type"],
      ["combobox", "Currency"],
      ["spinbutton", "Payment terms (days)"],
    ]);
  });

  test("brand overview", async ({ page }) => {
    const brand = await seedBrand();
    await page.goto(`/admin/brands/${brand.organizationId}`);
    await expectNamed(page, [
      ["textbox", "Name"],
      ["textbox", "Billing email"],
      ["textbox", "Tax ID"],
      ["combobox", "Tax ID type"],
      ["combobox", "Currency"],
      ["spinbutton", "Payment terms (days)"],
    ]);
  });

  test("new campaign, per line item", async ({ page, stripe }) => {
    const brand = await seedBrand({
      stripeCustomerId: await stripe.seedCustomer(),
    });
    await page.goto("/admin/campaigns/new");
    await expectNamed(page, [["combobox", "Brand"]]);
    await selectComboboxOption(
      page,
      "Select a brand…",
      brand.name,
      new RegExp(brand.name),
    );
    const addLine = page.getByRole("button", { name: "Add line" });
    await addLine.click();
    await addLine.click();
    await expectNamed(page, [
      ["combobox", "Creator, line 1"],
      ["textbox", "Deliverable, line 1"],
      ["textbox", "Amount, line 1"],
      ["combobox", "Creator, line 2"],
      ["textbox", "Deliverable, line 2"],
      ["textbox", "Amount, line 2"],
    ]);
  });
});
