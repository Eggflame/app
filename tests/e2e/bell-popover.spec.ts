import { expect, test } from "../fixtures";
import { prisma } from "../helpers/db";
import { ADMIN_EMAIL } from "../setup/sandbox";

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 667, height: 375 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

test.beforeAll(async () => {
  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: ADMIN_EMAIL },
    select: { id: true },
  });
  await prisma.notification.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({
      userId: admin.id,
      type: "generic" as const,
      title: `Bell popover check ${i + 1} with a title long enough to wrap on a phone`,
      body: "Body text for the bell popover check",
    })),
  });
});

test.afterAll(async () => {
  await prisma.notification.deleteMany({
    where: { title: { startsWith: "Bell popover check" } },
  });
});

for (const viewport of VIEWPORTS) {
  test(`the notification popover stays on screen at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/admin");
    if (viewport.width < 768) {
      await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    }
    await page.getByRole("button", { name: /^Notifications/ }).click();
    const popover = page
      .getByRole("dialog")
      .filter({ hasText: "Mark all read" });
    await expect(
      popover.getByText(/^Bell popover check/).first(),
    ).toBeVisible();
    await expect(popover).toBeInViewport({ ratio: 1 });
    await expect(
      popover.getByRole("link", { name: "See all notifications" }),
    ).toBeInViewport({ ratio: 1 });
    if (viewport.width >= 768) {
      await expect(popover).toHaveAttribute("data-side", "right");
    }
  });
}
