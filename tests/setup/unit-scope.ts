/**
 * Picks the unit tests a pull request runs. The changed files go to
 * `vitest related`, which walks the module graph to the tests that import
 * them. Tests that read the repo outside the module graph always run, and so
 * do the tests that import a `src` module that lists source files. A change
 * Vitest cannot trace prints nothing, which means the full suite.
 *
 *   git diff --name-only BASE HEAD | tsx tests/setup/unit-scope.ts
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

const UNIT_TEST = /\.test\.tsx?$/;
const MODULE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
const TRACED_DIRS = /^(src|scripts|lint|tests)\//;
const UNTRACED = /^src\/test\/|\/__mocks__\//;

const READS_REPO =
  /readdirSync|globSync|readdir\(|\bglob\(|import\.meta\.glob|ls-files|sourceFiles|source-files|readFileSync\([^)]*\.tsx?\b/;

/** Whether a change can reach tests that Vitest's module graph does not show. */
export const forcesFullRun = (file: string, exists: boolean) =>
  !exists ||
  !MODULE.test(file) ||
  !TRACED_DIRS.test(file) ||
  UNTRACED.test(file);

const LISTS_FILES = /readdirSync|globSync|readdir\(|\bglob\(|ls-files/;

const SPAWNS = /spawnSync|execFileSync|execSync|spawn\(|execFile\(/;
const NAMES_TS = /\.tsx?["'`]|\btsx\b/;

export const readsRepo = (source: string) =>
  READS_REPO.test(source) || (SPAWNS.test(source) && NAMES_TS.test(source));

export const listsSourceFiles = (file: string, source: string) =>
  file.startsWith("src/") && !UNIT_TEST.test(file) && LISTS_FILES.test(source);

export const unitScope = (
  changed: string[],
  exists: (file: string) => boolean,
  repoReaders: string[],
): { full: true } | { full: false; files: string[] } => {
  if (changed.length === 0) return { full: true };
  if (changed.some((file) => forcesFullRun(file, exists(file)))) {
    return { full: true };
  }
  return {
    full: false,
    files: [...new Set([...changed, ...repoReaders])].sort(),
  };
};

const modules = (): string[] =>
  ["src", "tests", "scripts", "lint"].flatMap((dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
      .map((file) => path.posix.join(dir, file.split(path.sep).join("/")))
      .filter((file) => MODULE.test(file) && !file.includes("node_modules")),
  );

const main = () => {
  const changed = readFileSync(0, "utf8").split("\n").filter(Boolean);
  const readers = modules().filter((file) => {
    const source = readFileSync(path.join(ROOT, file), "utf8");
    return (
      (UNIT_TEST.test(file) && readsRepo(source)) ||
      listsSourceFiles(file, source)
    );
  });
  const scope = unitScope(
    changed,
    (file) => existsSync(path.join(ROOT, file)),
    readers,
  );
  if (!scope.full) console.log(scope.files.join("\n"));
};

if (require.main === module) main();
