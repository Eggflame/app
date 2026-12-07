import { existsSync, globSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const redirectOnly = [
  "src/app/admin/campaigns/[id]/deliverables/page.tsx",
  "src/app/admin/settings/page.tsx",
];
const pages = globSync("src/app/admin/**/page.tsx").filter(
  (page) => !redirectOnly.includes(page),
);
const skeletons = globSync("src/app/admin/**/loading.tsx");

describe("admin loading skeletons", () => {
  it("finds the pages", () => {
    expect(pages).not.toHaveLength(0);
    expect(redirectOnly.filter((page) => !existsSync(page))).toEqual([]);
  });

  it.each(pages)("%s has its own loading.tsx", (page) => {
    expect(existsSync(join(dirname(page), "loading.tsx"))).toBe(true);
  });

  it.each(skeletons)("%s only announces that it is loading", async (file) => {
    const { default: Loading } = await import(resolve(file));
    const html = renderToStaticMarkup(createElement(Loading));
    expect(html.match(/role="status"[^>]*>Loading</g)).toHaveLength(1);
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toMatch(/aria-controls|role="tab"|Not released yet/);
  });
});
