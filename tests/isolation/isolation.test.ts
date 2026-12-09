import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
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

it("clears every singleton that the source keeps on globalThis", () => {
  const setup = readFileSync(path("../../src/test/setup.ts"), "utf8");
  const singletons = globSync("**/*.{ts,tsx}", { cwd: path("../../src") })
    .filter((file) => !file.startsWith("test/"))
    .flatMap((file) => {
      const source = readFileSync(path(`../../src/${file}`), "utf8");
      return [...source.matchAll(/\bglobalFor\w+\.(\w+)/g)].map(
        (match) => match[1],
      );
    });

  expect(singletons).not.toEqual([]);
  for (const name of singletons) {
    expect(setup).toContain(`Reflect.deleteProperty(worker, "${name}")`);
  }
});
