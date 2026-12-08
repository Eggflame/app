/**
 * Picks the tests a pull request runs from the files it changes. A change
 * that stays inside one UI area runs that area's tests and the money and
 * auth core; any other change prints nothing, which means the full suite.
 * The merge queue always runs the full suite.
 *
 *   git diff --name-only BASE HEAD | tsx tests/setup/affected.ts e2e
 *   git diff --name-only BASE HEAD | tsx tests/setup/affected.ts unit
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

/** UI areas without money or auth logic. Every other source path runs the full suite. */
const AREAS = [
  "brand-app",
  "brands",
  "campaigns",
  "creator-app",
  "creators",
  "deliverables",
  "notifications",
  "team",
] as const;

export const CORE_SPECS = [
  "tests/e2e/auth.spec.ts",
  "tests/e2e/brand-access.spec.ts",
  "tests/e2e/brand-sign-in.spec.ts",
  "tests/e2e/invoices.spec.ts",
  "tests/e2e/payouts.spec.ts",
  "tests/e2e/self-billed.spec.ts",
  "tests/api/invoices.spec.ts",
  "tests/api/payouts.spec.ts",
  "tests/api/session.spec.ts",
];

const SPEC = /^tests\/(e2e|api)\/[^/]+\.spec\.ts$/;
const UNIT_TEST = /\.test\.tsx?$/;
const IGNORED = /^(docs\/|\.vscode\/)|\.md$/;
const SCANS_FILES =
  /readFileSync|readdirSync|globSync|readdir\(|glob\(|execFileSync/;

const areaOf = (file: string): string | undefined => {
  const match =
    /^src\/app\/(?:admin|brand|creator)\/([^/]+)\//.exec(file) ??
    /^src\/features\/([^/]+)\/components\//.exec(file);
  const area = match?.[1];
  return AREAS.find((known) => known === area);
};

type Scope =
  | { full: true }
  | { full: false; areas: string[]; specs: string[]; units: string[] };

export const scopeOf = (changed: string[]): Scope => {
  const areas = new Set<string>();
  const specs = new Set<string>();
  const units = new Set<string>();
  for (const file of changed) {
    if (IGNORED.test(file)) continue;
    if (SPEC.test(file)) {
      specs.add(file);
      continue;
    }
    if (UNIT_TEST.test(file) && !file.startsWith("tests/")) {
      units.add(file);
      continue;
    }
    const area = areaOf(file);
    if (!area) return { full: true };
    areas.add(area);
    units.add(file);
  }
  return {
    full: false,
    areas: [...areas],
    specs: [...specs],
    units: [...units],
  };
};

/** The word a spec must mention to cover an area: `brand-app` → `brand`. */
const stemOf = (area: string) => area.replace(/-app$/, "").replace(/s$/, "");

export const specsFor = (
  scope: Exclude<Scope, { full: true }>,
  allSpecs: Record<string, string>,
) => {
  const stems = scope.areas.map(stemOf);
  const covering = Object.entries(allSpecs)
    .filter(([, source]) =>
      stems.some((stem) => source.toLowerCase().includes(stem)),
    )
    .map(([file]) => file);
  return [...new Set([...CORE_SPECS, ...scope.specs, ...covering])].sort();
};

/** Tests outside the feature and page folders, and tests that read the repo, guard every change. */
export const isGuard = (file: string, source: string) =>
  !/^src\/(features\/[^/]+|app|components)\//.test(file) ||
  SCANS_FILES.test(source);

const filesUnder = (dir: string, pattern: RegExp): string[] =>
  readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .map((file) => path.posix.join(dir, file.split(path.sep).join("/")))
    .filter((file) => pattern.test(file));

const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const main = ([kind]: string[]) => {
  const changed = readFileSync(0, "utf8").split("\n").filter(Boolean);
  const scope = scopeOf(changed);
  if (scope.full) return;
  if (kind === "e2e") {
    const specs = Object.fromEntries(
      [...filesUnder("tests/e2e", SPEC), ...filesUnder("tests/api", SPEC)].map(
        (file) => [file, read(file)],
      ),
    );
    console.log(specsFor(scope, specs).join("\n"));
    return;
  }
  if (kind === "unit") {
    const guards = ["src", "tests", "scripts"]
      .flatMap((dir) => filesUnder(dir, UNIT_TEST))
      .filter((file) => !file.includes("node_modules"))
      .filter((file) => isGuard(file, read(file)));
    const present = scope.units.filter((file) =>
      existsSync(path.join(ROOT, file)),
    );
    console.log([...new Set([...present, ...guards])].sort().join("\n"));
    return;
  }
  throw new Error("usage: affected.ts e2e|unit < changed-files");
};

if (require.main === module) main(process.argv.slice(2));
