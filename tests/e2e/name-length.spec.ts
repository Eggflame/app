import { expect, test } from "../fixtures";

test("a brand name stops at 120 characters with a counter near the limit", async ({
  page,
}) => {
  await page.goto("/admin/brands/new");
  const main = page.getByRole("main");
  const name = main.getByLabel("Brand name");

  await name.fill("a".repeat(99));
  await expect(main.getByText("/120")).toHaveCount(0);

  await name.pressSequentially("b".repeat(30));
  await expect(name).toHaveValue(`${"a".repeat(99)}${"b".repeat(21)}`);
  await expect(main.getByText("120/120")).toBeVisible();
});
