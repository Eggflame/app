import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const path = (relative: string) =>
  fileURLToPath(new URL(relative, import.meta.url));

it("clears every singleton that the source keeps on globalThis", () => {
  const setup = readFileSync(path("./setup.ts"), "utf8");
  const singletons = globSync("**/*.{ts,tsx}", { cwd: path("..") })
    .filter((file) => !file.startsWith("test/"))
    .flatMap((file) => {
      const source = readFileSync(path(`../${file}`), "utf8");
      return [...source.matchAll(/\bglobalFor\w+\.(\w+)/g)].map(
        (match) => match[1],
      );
    });

  expect(singletons).not.toEqual([]);
  for (const name of singletons) {
    expect(setup).toContain(`Reflect.deleteProperty(worker, "${name}")`);
  }
});
