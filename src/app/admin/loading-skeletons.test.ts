import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const pages = globSync("src/app/admin/**/page.tsx").filter(
  (page) => !/\bredirect\(/.test(readFileSync(page, "utf8")),
);

describe("admin loading skeletons", () => {
  it.each(pages)("%s has its own loading.tsx", (page) => {
    expect(existsSync(join(dirname(page), "loading.tsx"))).toBe(true);
  });
});
