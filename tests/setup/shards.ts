/**
 * Splits the e2e suite into shards of equal duration. Playwright's own
 * `--shard` cuts by test count, and one spec file holds a quarter of the run.
 *
 *   tsx tests/setup/shards.ts plan 2/4 shard.txt   writes shard 2's test list
 *   tsx tests/setup/shards.ts plan 2/4 shard.txt specs.txt   only from those spec files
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

/**
 * Longest test first onto the lightest shard. A test with no recorded
 * duration counts as the median one.
 */
export const planShards = (
  keys: string[],
  durations: Durations,
  total: number,
): string[][] => {
  const fallback = median(Object.values(durations));
  const weighted = [...new Set(keys)]
    .map((key) => ({ key, weight: durations[key] ?? fallback }))
    .sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key));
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

const listTests = () =>
  testsOf(
    JSON.parse(
      execFileSync(
        "pnpm",
        ["exec", "playwright", "test", "--list", "--reporter=json"],
        {
          encoding: "utf8",
          maxBuffer: 64 * 1024 * 1024,
        },
      ),
    ),
  ).map(({ key }) => key);

const main = ([command, ...args]: string[]) => {
  if (command === "plan" && (args.length === 2 || args.length === 3)) {
    const { current, total } = parseShard(args[0]);
    const tests = onlySpecs(listTests(), readList(args[2]));
    const shard = planShards(tests, readDurations(), total)[current - 1];
    writeFileSync(args[1], `${shard.join("\n")}\n`);
    console.log(`[e2e] shard ${current}/${total}: ${shard.length} tests`);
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
    "usage: shards.ts plan <n/total> <file> [specs] | update <report>",
  );
};

if (require.main === module) main(process.argv.slice(2));
