import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const css = readFileSync(join(SRC, "app/globals.css"), "utf8");

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter(
    (file) =>
      /\.tsx?$/.test(file) &&
      !/\.test\.tsx?$/.test(file) &&
      !file.startsWith("emails/"),
  )
  .map((file) => ({ file, text: readFileSync(join(SRC, file), "utf8") }));

const filesMatching = (pattern: RegExp, except: string[] = []) =>
  sources
    .filter(({ file, text }) => !except.includes(file) && pattern.test(text))
    .map(({ file }) => file);

describe("type scale", () => {
  it("sets no font size in pixels or rems outside the scale", () => {
    expect(filesMatching(/text-\[[\d.]+(px|rem)\]/)).toEqual([]);
  });

  it("uses only the named sizes, with page-title and stat for large text", () => {
    expect(filesMatching(/(?<![\w-])text-(\d?xl)(?![\w-])/)).toEqual([]);
  });

  it("applies the heading font only through utilities of 18 px and up", () => {
    expect(filesMatching(/font-heading|font-brand/)).toEqual([]);

    const headingRules = [...css.matchAll(/\{([^{}]*)\}/g)]
      .map(([, body]) => body)
      .filter((body) => /font-family:[^;]*var\(--font-heading\)/.test(body));
    expect(headingRules.length).toBeGreaterThan(0);
    for (const body of headingRules) {
      const rem = Number(body.match(/font-size:\s*([\d.]+)rem/)?.[1]);
      expect(rem * 16).toBeGreaterThanOrEqual(18);
    }
  });

  it("renders every h1 through PageTitle", () => {
    expect(
      filesMatching(/<h1\b/, [
        "components/shared/page-title.tsx",
        "app/global-error.tsx",
      ]),
    ).toEqual([]);
  });

  it("sets letter-spacing only in the caps utility", () => {
    expect(filesMatching(/(?<![\w-])tracking-/)).toEqual([]);
    const spaced = [
      ...css.matchAll(/([^{}]+)\{[^{}]*letter-spacing[^{}]*\}/g),
    ].map(([, selector]) => selector.trim());
    expect(spaced).toEqual(["@utility caps"]);
  });
});

describe("spacing rhythm", () => {
  const source = (file: string) =>
    sources.find((entry) => entry.file === file)?.text ?? "";
  const gapOf = (text: string, anchor: string) =>
    Number(text.slice(text.indexOf(anchor)).match(/(?<![\w:-])gap-(\d+)/)?.[1]);

  it("sets the gap between fields to at least twice the label gap", () => {
    const field = source("components/ui/field.tsx");
    const labelGap = gapOf(field, "const fieldVariants");
    const fieldGap = gapOf(field, "function FieldGroup");
    expect(labelGap).toBeGreaterThan(0);
    expect(fieldGap).toBeGreaterThanOrEqual(labelGap * 2);
  });

  it("puts no Separator between page sections", () => {
    expect(
      filesMatching(/<Separator \/>/).filter((file) =>
        /SectionShell|Section\b/.test(source(file)),
      ),
    ).toEqual([]);
  });
});
