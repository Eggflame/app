import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIRECTIVE =
  /(?:\/\/|\/\*)\s*(?:biome-ignore(?:-all|-start)?\s|@ts-(?:expect-error|ignore|nocheck))/;
const ISSUE = /#\d+\b/;

const uncited = (file: string, source: string) =>
  source
    .split("\n")
    .flatMap((line, index) =>
      DIRECTIVE.test(line) && !ISSUE.test(line)
        ? [
            `${file}:${index + 1} suppresses a check without an issue. Fix the code, or file an issue and end this line with its number, like (#123).`,
          ]
        : [],
    );

const directive = (text: string) => `// ${text}`;

describe("lint and type suppressions", () => {
  it("rejects a suppression without an issue number", () => {
    for (const text of [
      "biome-ignore lint/suspicious/noExplicitAny: why",
      "biome-ignore-all lint: why",
      "@ts-expect-error: why",
      "@ts-ignore",
    ]) {
      expect(uncited("a.ts", directive(text))).toHaveLength(1);
    }
  });

  it("accepts a suppression that cites an issue", () => {
    expect(uncited("a.ts", directive("@ts-expect-error: why (#123)"))).toEqual(
      [],
    );
  });

  it("cites an issue for every suppression in the repo", () => {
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
        uncited(file, readFileSync(path.join(ROOT, file), "utf8")),
      ),
    ).toEqual([]);
  });
});
