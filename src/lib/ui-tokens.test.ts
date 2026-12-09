import { describe, expect, it } from "vitest";
import { sourceFiles } from "@/test/source-files";
import {
  TOKEN_ADVICE,
  type TokenRule,
  tokenViolations,
} from "@/test/ui-tokens";
import allowlist from "./ui-allowlist.json";

const TOKEN_FILES = ["app/globals.css", "emails/tokens.ts"];
const RULES = Object.keys(TOKEN_ADVICE) as TokenRule[];

describe.each([
  [
    "palette",
    '<p className="dark:text-gray-700 bg-black/60" />',
    '<p className="text-muted-foreground bg-neutral-tint" />',
    ["bg-black/60", "dark:text-gray-700"],
  ],
  [
    "colour",
    'const style = { color: "#ff0000", background: "oklch(0.5 0.1 30)" };',
    'const style = { color: "var(--primary)" }; // see #114',
    ["#ff0000", "oklch(0.5 0.1 30)"],
  ],
  [
    "arbitrary",
    '<p className="md:text-[13px] p-[20px] [box-shadow:none]" />',
    '<p className="data-[state=open]:text-small has-[>svg]:p-5 transition-[width] w-[var(--anchor-width)]" />',
    ["[box-shadow:none]", "md:text-[13px]", "p-[20px]"],
  ],
] as const)("the %s rule", (rule, broken, fixed, found) => {
  it("flags the broken fixture", () => {
    expect(tokenViolations(broken)[rule]).toEqual(found);
  });

  it("passes the fixed fixture", () => {
    expect(tokenViolations(fixed)[rule]).toEqual([]);
  });
});

describe("edge cases", () => {
  it("reads named colours and single-quoted classes", () => {
    const found = tokenViolations(
      `<path fill="white" className={cn('p-[20px]', 'text-red-500')} />`,
    );
    expect(found.colour).toEqual(['fill="white"']);
    expect(found.arbitrary).toEqual(["p-[20px]"]);
    expect(found.palette).toEqual(["text-red-500"]);
  });

  it("reads numbers and anchors as something other than colours", () => {
    expect(
      tokenViolations(
        '<a href="#face" fill="url(#fade)">Invoice #1001, issue #114</a>',
      ).colour,
    ).toEqual([]);
  });
});

describe("theme tokens in src", () => {
  const files = sourceFiles(/\.(tsx?|css)$/).filter(
    ({ file }) => !TOKEN_FILES.includes(file),
  );
  const actual = files.flatMap(({ file, source }) => {
    const found = tokenViolations(source);
    return RULES.flatMap((rule) =>
      found[rule].map((value) => ({ rule, file, value })),
    );
  });
  const allowed = RULES.flatMap((rule) =>
    Object.entries<string[]>(allowlist.tokens[rule]).flatMap(([file, values]) =>
      values.map((value) => ({ rule, file, value })),
    ),
  );
  const key = ({ rule, file, value }: (typeof actual)[number]) =>
    `${rule}: ${file}: ${value}`;

  it("adds no value outside the theme", () => {
    const known = new Set(allowed.map(key));
    expect(
      actual
        .filter((entry) => !known.has(key(entry)))
        .map((entry) => `${key(entry)}. ${TOKEN_ADVICE[entry.rule]}`),
    ).toEqual([]);
  });

  it("allowlists only values still in use", () => {
    const used = new Set(actual.map(key));
    expect(
      allowed
        .map(key)
        .filter((entry) => !used.has(entry))
        .map(
          (entry) =>
            `${entry}. Remove it from src/lib/ui-allowlist.json (#888).`,
        ),
    ).toEqual([]);
  });
});
