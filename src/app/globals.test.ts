import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const GLOBALS_CSS_PATH = join(process.cwd(), "src/app/globals.css");
const LAYOUT_TSX_PATH = join(process.cwd(), "src/app/layout.tsx");

describe("font theme tokens", () => {
  it("does not map any @theme font variable to itself", () => {
    const css = readFileSync(GLOBALS_CSS_PATH, "utf8");
    const themeBlocks = [
      ...css.matchAll(/@theme(?:\s+inline)?\s*\{([^}]*)\}/g),
    ];
    expect(themeBlocks.length).toBeGreaterThan(0);

    const fontVars = themeBlocks.flatMap(([, body]) => [
      ...body.matchAll(/(--font-[a-z0-9-]+)\s*:\s*([^;]+);/g),
    ]);
    expect(fontVars.length).toBeGreaterThan(0);

    for (const [, name, value] of fontVars) {
      expect(value).not.toContain(`var(${name})`);
    }
  });

  it("wires every @theme font var() reference to a next/font variable in layout.tsx", () => {
    const css = readFileSync(GLOBALS_CSS_PATH, "utf8");
    const layout = readFileSync(LAYOUT_TSX_PATH, "utf8");

    const themeFontRefs = [
      ...css.matchAll(/--font-[a-z0-9-]+\s*:\s*var\((--font-[a-z0-9-]+)\);/g),
    ].map(([, ref]) => ref);
    expect(themeFontRefs.length).toBeGreaterThan(0);

    for (const ref of themeFontRefs) {
      expect(layout).toContain(`variable: "${ref}"`);
    }
  });

  it("puts the next/font variable classes on <html>, where the root font resolves", () => {
    const layout = readFileSync(LAYOUT_TSX_PATH, "utf8");
    const htmlTag = layout.match(/<html\b[^>]*>/)?.[0] ?? "";

    for (const font of ["inter", "geistMono", "blinker"]) {
      expect(htmlTag).toContain(`\${${font}.variable}`);
    }
  });
});

describe("primary text colour", () => {
  it("uses text-primary-text, never the primary fill, for orange text", () => {
    const sourceFiles = readdirSync(join(process.cwd(), "src"), {
      recursive: true,
      encoding: "utf8",
    }).filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"));

    const offenders = sourceFiles.filter((file) =>
      /\btext-primary(?![-\w])/.test(
        readFileSync(join(process.cwd(), "src", file), "utf8"),
      ),
    );

    expect(offenders).toEqual([]);
  });
});

describe("shadow tokens", () => {
  it("gives each shadow step its own value in the light and dark themes", () => {
    const css = readFileSync(GLOBALS_CSS_PATH, "utf8");
    const blocks = [
      ...css.matchAll(/([^{}]+)\{([^{}]*--shadow-md[^{}]*)\}/g),
    ].map(([, selector, body]) => ({ selector: selector.trim(), body }));
    expect(blocks.map((block) => block.selector)).toEqual(
      expect.arrayContaining([":root", ".dark"]),
    );

    for (const { selector, body } of blocks) {
      if (selector !== ":root" && selector !== ".dark") continue;
      const values = [...body.matchAll(/--shadow-[a-z]+\s*:\s*([^;]+);/g)].map(
        ([, value]) => value.trim(),
      );
      expect(new Set(values).size).toBe(values.length);
    }
  });
});

describe("heading letter-spacing", () => {
  it("leaves the h1 to h3 rules at normal letter-spacing", () => {
    const css = readFileSync(GLOBALS_CSS_PATH, "utf8");
    const headingRules = [
      ...css.matchAll(/([^{}]*\bh[1-3]\b[^{}]*)\{([^{}]*)\}/g),
    ];
    expect(headingRules.length).toBeGreaterThan(0);

    for (const [, , body] of headingRules) {
      expect(body).not.toMatch(/letter-spacing/);
    }
  });

  it("gives no h1 to h3 element negative tracking", () => {
    const files = readdirSync(join(process.cwd(), "src"), {
      recursive: true,
      encoding: "utf8",
    }).filter((file) => file.endsWith(".tsx"));
    const offenders = files.filter((file) =>
      /<h[1-3]\b[^>]*tracking-(tight|tighter|\[-)/.test(
        readFileSync(join(process.cwd(), "src", file), "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
