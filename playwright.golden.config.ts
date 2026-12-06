import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/golden",
  outputDir: "./test-results/golden",
  snapshotPathTemplate: "{testDir}/screens/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  timeout: 120_000,
  expect: { timeout: 30_000, toHaveScreenshot: { maxDiffPixels: 0 } },
  projects: [
    { name: "screens", testMatch: "screens.spec.ts" },
    { name: "flow", testMatch: "flow.spec.ts", dependencies: ["screens"] },
  ],
});
