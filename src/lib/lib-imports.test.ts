import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const LIB_DIR = __dirname;
const ROOT = join(LIB_DIR, "..", "..");

const ALLOWED_FEATURE_IMPORTS: Record<string, string[]> = {
  "src/lib/fx.ts": ["@/features/fx/db"],
};

const RUNTIME_IMPORT = [
  /^\s*import\s+(?!type\b)[^;]*?from\s+["'](@\/features\/[^"']+)["']/gm,
  /^\s*import\s+["'](@\/features\/[^"']+)["']/gm,
  /^\s*export\s+(?!type\b)[^;]*?from\s+["'](@\/features\/[^"']+)["']/gm,
  /\bimport\(\s*["'](@\/features\/[^"']+)["']\s*\)/g,
];

function libSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__mocks__" ? [] : libSourceFiles(path);
    }
    if (!/\.tsx?$/.test(entry.name)) return [];
    if (/\.test\.tsx?$/.test(entry.name)) return [];
    return [path];
  });
}

function featureImports(source: string): string[] {
  return RUNTIME_IMPORT.flatMap((pattern) =>
    [...source.matchAll(pattern)].map((match) => match[1]),
  );
}

describe("src/lib stays free of feature imports", () => {
  const files = libSourceFiles(LIB_DIR).map((path) => ({
    file: relative(ROOT, path),
    source: readFileSync(path, "utf8"),
  }));

  it("finds the lib files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("allows only the listed runtime imports from features", () => {
    const violations = files.flatMap(({ file, source }) =>
      featureImports(source)
        .filter((target) => !ALLOWED_FEATURE_IMPORTS[file]?.includes(target))
        .map((target) => `${file} imports ${target}`),
    );
    expect(violations).toEqual([]);
  });

  it("lists only exceptions that are still used", () => {
    for (const [file, targets] of Object.entries(ALLOWED_FEATURE_IMPORTS)) {
      const entry = files.find((candidate) => candidate.file === file);
      expect(entry, `${file} exists`).toBeDefined();
      const used = featureImports(entry?.source ?? "");
      for (const target of targets) {
        expect(used, `${file} still imports ${target}`).toContain(target);
      }
    }
  });
});
