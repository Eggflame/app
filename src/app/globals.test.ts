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

    for (const font of ["instrumentSans", "geistMono", "bricolage"]) {
      expect(htmlTag).toContain(`\${${font}.variable}`);
    }
  });
});

describe("status tone tokens", () => {
  it("defines danger, warning and ok with a tint each, and info as an icon colour with no tint", () => {
    const css = readFileSync(GLOBALS_CSS_PATH, "utf8");

    for (const token of ["destructive", "warning", "success"]) {
      expect(css.match(new RegExp(`^  --${token}: `, "gm"))).toHaveLength(2);
      expect(css.match(new RegExp(`^  --${token}-tint: `, "gm"))).toHaveLength(
        2,
      );
    }
    expect(css.match(/^ {2}--info: /gm)).toHaveLength(2);
    expect(css).not.toMatch(/--info-tint\b/);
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
