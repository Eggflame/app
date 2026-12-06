import { expect, test } from "@playwright/test";
import {
  openContext,
  readDemo,
  setTheme,
  THEMES,
  VIEWPORTS,
  type ViewportName,
  visit,
} from "../sandbox/browser";

const SCREENS = [
  { name: "login", route: () => "/login" },
  { name: "admin-home", persona: "admin", route: () => "/admin" },
  {
    name: "admin-campaigns",
    persona: "admin",
    route: () => "/admin/campaigns",
  },
  {
    name: "admin-campaign",
    persona: "admin",
    route: (campaignId: string) => `/admin/campaigns/${campaignId}`,
  },
  { name: "admin-invoices", persona: "admin", route: () => "/admin/invoices" },
  { name: "admin-payouts", persona: "admin", route: () => "/admin/payouts" },
  { name: "admin-creators", persona: "admin", route: () => "/admin/creators" },
  { name: "brand-home", persona: "brand", route: () => "/brand" },
];

for (const screen of SCREENS) {
  for (const viewport of Object.keys(VIEWPORTS) as ViewportName[]) {
    test(`${screen.name} ${viewport}`, async ({ browser }) => {
      const demo = await readDemo();
      expect(demo.now, "start the sandbox with SANDBOX_NOW").toBeTruthy();
      const context = await openContext(browser, demo, {
        persona: screen.persona,
        viewport,
        theme: THEMES[0],
      });
      const page = await context.newPage();
      await visit(page, screen.route(demo.seeded.campaignId));
      for (const theme of THEMES) {
        await setTheme(page, theme);
        await expect
          .soft(page)
          .toHaveScreenshot(`${screen.name}--${viewport}--${theme}.png`, {
            fullPage: true,
          });
      }
      await context.close();
    });
  }
}
