/**
 * Splits the e2e suite into shards of equal duration. Playwright's own
 * `--shard` cuts by test count, and one spec file holds a quarter of the run.
 *
 *   tsx tests/setup/shards.ts plan 2/4 shard.txt   writes shard 2's test list
 *   tsx tests/setup/shards.ts plan 2/4 shard.txt specs.txt   only from those spec files
 *   tsx tests/setup/shards.ts plan 2/4 shard.txt --critical   only CRITICAL_SPECS
 *   tsx tests/setup/shards.ts count 7 specs.txt   how many of 7 shards those spec files need
 *   tsx tests/setup/shards.ts update report.json   refreshes the durations
 *
 * `plan` feeds `playwright test --test-list shard.txt`. `update` reads a JSON
 * report of a full CI run, for example from `playwright merge-reports
 * --reporter json` over the shards' blob reports.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const DURATIONS_FILE = path.join(__dirname, "e2e-durations.json");

type Durations = Record<string, number>;

interface ReportSuite {
  title: string;
  suites?: ReportSuite[];
  specs?: {
    title: string;
    tests: { projectName: string; results: { duration: number }[] }[];
  }[];
}

interface Report {
  suites: ReportSuite[];
}

export interface TestEntry {
  key: string;
  duration: number;
}

/** One line of a Playwright test list: `[project] › file › title path`. */
export const testsOf = (report: Report): TestEntry[] => {
  const entries: TestEntry[] = [];
  const walk = (suite: ReportSuite, titles: string[]) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        entries.push({
          key: [`[${test.projectName}]`, ...titles, spec.title].join(" › "),
          duration: test.results.reduce((sum, run) => sum + run.duration, 0),
        });
      }
    }
    for (const child of suite.suites ?? []) {
      walk(child, [...titles, child.title]);
    }
  };
  for (const file of report.suites) walk(file, [file.title]);
  return entries;
};

const median = (values: number[]) => {
  if (!values.length) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const weigh = (keys: string[], durations: Durations) => {
  const fallback = median(Object.values(durations));
  return [...new Set(keys)].map((key) => ({
    key,
    weight: durations[key] ?? fallback,
  }));
};

/**
 * Longest test first onto the lightest shard. A test with no recorded
 * duration counts as the median one.
 */
export const planShards = (
  keys: string[],
  durations: Durations,
  total: number,
): string[][] => {
  const weighted = weigh(keys, durations).sort(
    (a, b) => b.weight - a.weight || a.key.localeCompare(b.key),
  );
  const shards = Array.from({ length: total }, () => ({
    weight: 0,
    keys: [] as string[],
  }));
  for (const { key, weight } of weighted) {
    const lightest = shards.reduce((min, shard) =>
      shard.weight < min.weight ? shard : min,
    );
    lightest.keys.push(key);
    lightest.weight += weight;
  }
  return shards.map((shard) => shard.keys.sort());
};

/** The hotfix lane's smoke suite: sign-in, access, billing, money and core routes. */
export const CRITICAL_SPECS = [
  "tests/api/",
  "tests/e2e/amount-limit.spec.ts",
  "tests/e2e/auth.spec.ts",
  "tests/e2e/billing-info.spec.ts",
  "tests/e2e/brand-access.spec.ts",
  "tests/e2e/brand-sign-in.spec.ts",
  "tests/e2e/invoices.spec.ts",
  "tests/e2e/members.spec.ts",
  "tests/e2e/page-titles.spec.ts",
  "tests/e2e/payouts.spec.ts",
  "tests/e2e/self-billed.spec.ts",
  "tests/e2e/team-management.spec.ts",
];

const fileOf = (key: string) => key.split(" › ")[1] ?? "";

/** Throws when a listed spec matches no test, so a rename cannot empty the suite. */
export const criticalTests = (keys: string[], specs = CRITICAL_SPECS) => {
  const missing = specs.filter(
    (spec) => !keys.some((key) => fileOf(key).startsWith(spec)),
  );
  if (missing.length) {
    throw new Error(`critical specs match no test: ${missing.join(", ")}`);
  }
  return keys.filter((key) =>
    specs.some((spec) => fileOf(key).startsWith(spec)),
  );
};

const weightOf = (keys: string[], durations: Durations) =>
  weigh(keys, durations).reduce((sum, { weight }) => sum + weight, 0);

/**
 * The fewest shards that run `planned` with no shard heavier than a shard of
 * the full suite over `max` shards. Never 0: a shard also runs the integration
 * tests and the image smoke check.
 */
export const shardCount = (
  planned: string[],
  all: string[],
  durations: Durations,
  max: number,
) => {
  const budget = weightOf(all, durations) / max;
  const needed = Math.ceil(weightOf(planned, durations) / budget - 1e-9);
  return Math.max(1, Math.min(max, needed, new Set(planned).size));
};

export const parseShard = (value: string) => {
  const match = /^(\d+)\/(\d+)$/.exec(value);
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!match || current < 1 || current > total) {
    throw new Error(`expected a shard like 2/4, got "${value}"`);
  }
  return { current, total };
};

const readDurations = (): Durations =>
  JSON.parse(readFileSync(DURATIONS_FILE, "utf8"));

/** Keeps the tests of the listed spec files. An empty list keeps every test. */
export const onlySpecs = (keys: string[], specs: string[]) =>
  specs.length
    ? keys.filter((key) => specs.includes(key.split(" › ")[1]))
    : keys;

const readList = (file: string | undefined) =>
  file ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [];

const listTests = () => {
  const report: Report & { errors?: { message?: string }[] } = JSON.parse(
    execFileSync(
      "pnpm",
      ["exec", "playwright", "test", "--list", "--reporter=json"],
      {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      },
    ),
  );
  const keys = testsOf(report).map(({ key }) => key);
  if (report.errors?.length || !keys.length) {
    throw new Error(
      `playwright could not list the tests: ${report.errors?.[0]?.message ?? "no tests"}`,
    );
  }
  return keys;
};

const main = ([command, ...args]: string[]) => {
  const critical = args[2] === "--critical";
  if (command === "plan" && (args.length === 2 || args.length === 3)) {
    const { current, total } = parseShard(args[0]);
    const tests = critical
      ? criticalTests(listTests())
      : onlySpecs(listTests(), readList(args[2]));
    const shard = planShards(tests, readDurations(), total)[current - 1];
    if (critical && !shard.length) {
      throw new Error(`shard ${current}/${total} is empty`);
    }
    writeFileSync(args[1], `${shard.join("\n")}\n`);
    console.log(`[e2e] shard ${current}/${total}: ${shard.length} tests`);
    return;
  }
  if (command === "count" && (args.length === 1 || args.length === 2)) {
    const max = Number(args[0]);
    if (!Number.isInteger(max) || max < 1) {
      throw new Error(`expected a shard count, got "${args[0]}"`);
    }
    const all = listTests();
    console.log(
      shardCount(onlySpecs(all, readList(args[1])), all, readDurations(), max),
    );
    return;
  }
  if (command === "update" && args.length === 1) {
    const durations = Object.fromEntries(
      testsOf(JSON.parse(readFileSync(args[0], "utf8")))
        .filter(({ duration }) => duration > 0)
        .map(({ key, duration }) => [key, duration])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
    );
    writeFileSync(DURATIONS_FILE, `${JSON.stringify(durations, null, 2)}\n`);
    console.log(`[e2e] recorded ${Object.keys(durations).length} durations`);
    return;
  }
  throw new Error(
    "usage: shards.ts plan <n/total> <file> [specs | --critical] | count <max> [specs] | update <report>",
  );
};

if (require.main === module) main(process.argv.slice(2));
