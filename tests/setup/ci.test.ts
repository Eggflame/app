import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inCI } from "./ci";

describe("inCI", () => {
  it("is true only when CI is true", () => {
    expect(inCI({ CI: "true" })).toBe(true);
    for (const CI of [undefined, "", "false", "0", "1"]) {
      expect(inCI({ CI })).toBe(false);
    }
  });

  it("is the only reader of the CI variable", () => {
    const files = execFileSync(
      "git",
      ["ls-files", "*.ts", "*.tsx", "*.mts", "*.mjs", "*.js"],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter((file) => file && file !== "tests/setup/ci.ts");
    const readers = files.filter((file) =>
      /\benv\.CI\b|env\[["']CI["']\]/.test(readFileSync(file, "utf8")),
    );

    expect(
      readers,
      "Read the CI variable with inCI from tests/setup/ci.ts, so every tool agrees on what counts as CI.",
    ).toEqual([]);
  });
});
