/**
 * Picks the tests a pull request runs from the files it changes. A change
 * that stays inside one UI area runs that area's tests and the money and
 * auth core; any other change prints nothing, which means the full suite.
 * The merge queue runs all unit and integration tests, and the full e2e
 * suite runs after the devserver deploy.
 *
 *   git diff --name-only BASE HEAD | tsx tests/setup/affected.ts e2e
 *   git diff --name-only BASE HEAD | tsx tests/setup/affected.ts unit
 *   git diff --name-only BASE HEAD | tsx tests/setup/affected.ts integration
 *
 * `unit` and `integration` print the files to pass to `vitest related`.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

/** Feature areas whose components may narrow. Every other source path runs the full suite. */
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

/** A component that names money or auth runs the full suite, wherever it lives. */
const MONEY_OR_AUTH =
  /cents|toMajor|stripe|payout|invoice|settle|transfer|\bfees?\b|refund|require[A-Z]|session|\bauth|organizationId/i;

const areaOf = (file: string, source: string | undefined) => {
  const area = /^src\/features\/([^/]+)\/components\//.exec(file)?.[1];
  if (source === undefined || MONEY_OR_AUTH.test(source)) return undefined;
  return AREAS.find((known) => known === area);
};

type Scope =
  | { full: true }
  | { full: false; areas: string[]; specs: string[]; units: string[] };

export const scopeOf = (
  changed: string[],
  sourceOf: (file: string) => string | undefined,
): Scope => {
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
    const area = areaOf(file, sourceOf(file));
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
  const scope = scopeOf(changed, (file) =>
    existsSync(path.join(ROOT, file)) ? read(file) : undefined,
  );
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
  const present = scope.units.filter((file) =>
    existsSync(path.join(ROOT, file)),
  );
  if (kind === "integration") {
    console.log(present.join("\n"));
    return;
  }
  if (kind === "unit") {
    const guards = ["src", "tests", "scripts"]
      .flatMap((dir) => filesUnder(dir, UNIT_TEST))
      .filter((file) => !file.includes("node_modules"))
      .filter((file) => isGuard(file, read(file)));
    console.log([...new Set([...present, ...guards])].sort().join("\n"));
    return;
  }
  throw new Error("usage: affected.ts e2e|unit|integration < changed-files");
};

if (require.main === module) main(process.argv.slice(2));
