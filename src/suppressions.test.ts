import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIRECTIVE =
  /(?:\/\/|\/\*)\s*(?:biome-ignore(?:-all|-start)?\s|@ts-(?:expect-error|ignore|nocheck))/;
const BANNED = /@ts-(?:ignore|nocheck)\b/;
const REASON =
  /biome-ignore(?:-all|-start)?\s+[^\s:]+:\s*\S|@ts-expect-error\s*:?\s*[\w(#]/;

const unexplained = (file: string, source: string) =>
  source.split("\n").flatMap((line, index) => {
    if (!DIRECTIVE.test(line)) return [];
    if (BANNED.test(line)) {
      return [
        `${file}:${index + 1} uses @ts-ignore or @ts-nocheck. Fix the type, or use @ts-expect-error with the reason.`,
      ];
    }
    return REASON.test(line)
      ? []
      : [
          `${file}:${index + 1} suppresses a check without a reason. Fix the code, or say on this line why the check is wrong here.`,
        ];
  });

const directive = (text: string) => `// ${text}`;

describe("lint and type suppressions", () => {
  it("rejects a suppression without a reason", () => {
    for (const text of [
      "biome-ignore lint/suspicious/noExplicitAny",
      "biome-ignore lint/suspicious/noExplicitAny:",
      "@ts-expect-error",
      "@ts-ignore: why",
      "@ts-nocheck",
    ]) {
      expect(unexplained("a.ts", directive(text))).toHaveLength(1);
    }
  });

  it("accepts a suppression that says why", () => {
    for (const text of [
      "biome-ignore lint/suspicious/noExplicitAny: why",
      "biome-ignore-all lint/plugin/x: why",
      "@ts-expect-error: why",
      "@ts-expect-error why (#123)",
    ]) {
      expect(unexplained("a.ts", directive(text))).toEqual([]);
    }
  });

  it("gives a reason for every suppression in the repo", () => {
    const files = execFileSync(
      "git",
      [
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "*.ts",
        "*.tsx",
        "*.mts",
        "*.js",
        "*.mjs",
        "*.css",
      ],
      { cwd: ROOT, encoding: "utf8" },
    )
      .split("\n")
      .filter(Boolean);

    expect(
      files.flatMap((file) =>
        unexplained(file, readFileSync(path.join(ROOT, file), "utf8")),
      ),
    ).toEqual([]);
  });
});
