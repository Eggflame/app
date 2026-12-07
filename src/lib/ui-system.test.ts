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

describe("status colours", () => {
  const block = (selector: string) =>
    css.match(new RegExp(`\\n${selector} \\{([^}]*)\\}`))?.[1] ?? "";
  const light = block(":root");
  const dark = block("\\.dark");
  const theme = block("@theme");
  const token = (body: string, name: string) =>
    body.match(new RegExp(`--${name}: ([^;]+);`))?.[1];
  const oklch = (value = "") => {
    const [l, c, h] = (value.match(/[\d.]+/g) ?? []).map(Number);
    const a = c * Math.cos((h * Math.PI) / 180);
    const b = c * Math.sin((h * Math.PI) / 180);
    return { h, lab: [l, a, b] };
  };
  const toLinear = ([l, a, b]: number[]) => {
    const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
      -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
      -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
    ];
  };
  const toLab = ([r, g, b]: number[]) => {
    const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z,
      1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z,
      0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z,
    ];
  };
  const deuteranopia = (lab: number[]) => {
    const [r, g, b] = toLinear(lab);
    return toLab(
      [
        0.367322 * r + 0.860646 * g - 0.227968 * b,
        0.280085 * r + 0.672501 * g + 0.047413 * b,
        -0.01182 * r + 0.04294 * g + 0.968881 * b,
      ].map((channel) => Math.max(0, channel)),
    );
  };
  const distance = (a: number[], b: number[]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  it("defines solid, tint, border and text tokens for every role in both themes", () => {
    const missing = ["success", "warning", "destructive", "info", "neutral"]
      .flatMap((role) => [
        role,
        `${role}-tint`,
        `${role}-border`,
        `${role}-text`,
      ])
      .filter(
        (name) =>
          !token(light, name) ||
          !token(dark, name) ||
          token(theme, `color-${name}`) !== `var(--${name})`,
      );
    expect(missing).toEqual([]);
  });

  it("sets no opacity on a status colour class", () => {
    expect(
      filesMatching(/(success|warning|destructive|info|neutral)(-[a-z]+)?\/\d/),
    ).toEqual([]);
  });

  it("uses no raw palette colour class", () => {
    expect(
      filesMatching(
        /(bg|text|border|ring|fill|stroke)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|pink|rose|slate|gray|zinc|stone)-\d{2,3}/,
      ),
    ).toEqual([]);
  });

  it.each([
    ["light", light],
    ["dark", dark],
  ])("keeps destructive apart from primary in the %s theme", (_, body) => {
    const primary = oklch(token(body, "primary"));
    const destructive = oklch(token(body, "destructive"));
    const hueGap = Math.abs(primary.h - destructive.h);
    expect(
      Math.min(hueGap, 360 - hueGap) >= 25 ||
        distance(primary.lab, destructive.lab) >= 0.15,
    ).toBe(true);
  });

  it("takes chart series from tokens that stay apart under deuteranopia", () => {
    expect(filesMatching(/["'`]oklch\(/)).toEqual([]);

    const series = [...light.matchAll(/--chart-series-\d: ([^;]+);/g)].map(
      ([, value]) => oklch(value).lab,
    );
    expect(series).toHaveLength(8);
    for (const [index, a] of series.entries()) {
      for (const b of series.slice(index + 1)) {
        expect(distance(a, b)).toBeGreaterThanOrEqual(0.1);
        expect(
          distance(deuteranopia(a), deuteranopia(b)),
        ).toBeGreaterThanOrEqual(0.1);
      }
    }
  });
});

describe("links and blocking text", () => {
  const source = (file: string) =>
    sources.find((entry) => entry.file === file)?.text ?? "";

  it("underlines text links at rest", () => {
    expect(
      filesMatching(/hover:underline/).filter(
        (file) => !file.startsWith("components/ui/"),
      ),
    ).toEqual([]);
    expect(css).toMatch(
      /@utility text-link \{\s*text-decoration-line: underline;/,
    );
    expect(source("components/shared/text-link.tsx")).toContain("text-link");
  });

  it("keeps link text at weight 500 or lighter", () => {
    expect(filesMatching(/<(a|Link)\b[^>]*font-(semibold|bold)/)).toEqual([]);
    expect(source("components/shared/row-link.tsx")).toContain("font-medium");
  });

  it.each([
    "features/payouts/components/admin/payout-release-footer.tsx",
    "components/ui/sticky-footer.tsx",
  ])("shows the blocking reason in %s at 14 px with a warning icon", (file) => {
    expect(source(file)).toContain("TriangleAlert");
    expect(source(file)).toContain("text-sm text-foreground");
    expect(source(file)).not.toMatch(/text-(xs|micro|small)\b/);
  });
});

describe("fewer boxes", () => {
  const source = (file: string) =>
    sources.find((entry) => entry.file === file)?.text ?? "";

  it("shows every empty state through EmptyState", () => {
    expect(filesMatching(/>\s*(No|Nothing)\b[^<>{}]*\byet\b/)).toEqual([]);
    expect(filesMatching(/EmptyRows/)).toEqual([]);
    expect(
      filesMatching(/@\/components\/ui\/empty"/, [
        "components/shared/empty-state.tsx",
      ]),
    ).toEqual([]);
  });

  it("puts no box around a detail list", () => {
    for (const file of [
      "features/invoices/components/admin/invoice-detail-body.tsx",
      "features/payouts/components/admin/payout-detail-body.tsx",
    ]) {
      expect(source(file)).not.toMatch(/<(dl|div|p)\b[^>]*rounded-lg border/);
    }
  });

  it("divides the campaign rail with spacing and gives it one key figure", () => {
    const dir = "features/campaigns/components/admin/campaign-settlement";
    expect(source(`${dir}/rail-card.tsx`)).not.toContain("border-t");
    expect(source(`${dir}/money-rows.tsx`).match(/text-base/g)).toHaveLength(1);
  });

  it("leaves the red on the brand invoices table to the status", () => {
    expect(
      source("features/brand-app/components/brand-invoices-columns.tsx"),
    ).not.toContain("text-destructive");
  });
});
