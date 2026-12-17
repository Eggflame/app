import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const path = (relative: string) =>
  fileURLToPath(new URL(relative, import.meta.url));

it("leaks no state between two test files that share a worker", {
  timeout: 30_000,
}, () => {
  const run = spawnSync(
    process.execPath,
    [
      path("../../node_modules/vitest/vitest.mjs"),
      "run",
      "--root",
      path("../.."),
      "--config",
      path("./vitest.config.ts"),
    ],
    { encoding: "utf8", timeout: 25_000 },
  );

  expect(run.stdout + run.stderr).toContain("4 passed");
  expect(run.status).toBe(0);
});
