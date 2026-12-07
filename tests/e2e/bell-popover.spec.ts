import { expect, test } from "../fixtures";

for (const width of [320, 375, 768, 1280]) {
  test(`the notification popover stays on screen at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/admin");
    if (width < 768) {
      await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    }
    await page.getByRole("button", { name: /^Notifications/ }).click();
    const popover = page
      .getByRole("dialog")
      .filter({ hasText: "Mark all read" });
    await expect(popover).toBeVisible();
    await expect(popover).toHaveAttribute(
      "data-side",
      width < 768 ? "bottom" : "right",
    );
    const box = await popover.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
  });
}
