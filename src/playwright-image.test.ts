import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

it("runs e2e in the Playwright image that matches @playwright/test", () => {
  const workflow = readFileSync(
    path.join(ROOT, ".github/workflows/devserver.yaml"),
    "utf8",
  );
  const { version } = JSON.parse(
    readFileSync(
      path.join(ROOT, "node_modules/@playwright/test/package.json"),
      "utf8",
    ),
  );

  expect(workflow).toContain(`mcr.microsoft.com/playwright:v${version}-noble`);
});
