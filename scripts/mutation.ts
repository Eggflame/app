import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { dirname } from "node:path";
import {
  type Report,
  type Summary,
  summarize,
  survivors,
  table,
} from "./mutation-report";
import { pathGlobs } from "./mutation-shards";

const REPORT = "reports/mutation/mutation.json";
const BASELINE = "tests/mutation/baseline.json";
const SURVIVORS = "tests/mutation/survivors.txt";

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const args = process.argv.slice(2);
const writeBaseline = args.includes("--update-baseline");
const paths = args.filter((arg) => arg !== "--update-baseline");

if (process.env.GITHUB_ACTIONS !== "true") {
  fail(
    'Mutation testing runs only in CI, not on this machine. Start the mutation workflow on your pushed branch:\n  gh workflow run mutation.yaml --ref <branch> -f path="src/features/payouts src/lib/money.ts"\nLeave path empty for the default set, or pass -f since=origin/main for the files the branch changed.',
  );
}
if (writeBaseline && paths.length > 0) {
  fail("The baseline covers the default set. Remove the paths.");
}

const globs = paths.flatMap((path) => {
  try {
    return pathGlobs(path);
  } catch (error) {
    return fail((error as Error).message);
  }
});

const concurrency =
  Number(process.env.MUTATION_CONCURRENCY) || availableParallelism();
const incrementalFile =
  process.env.MUTATION_INCREMENTAL_FILE ??
  `reports/incremental/${createHash("sha1").update(paths.join(" ")).digest("hex").slice(0, 12)}.json`;
mkdirSync(dirname(incrementalFile), { recursive: true });

rmSync("reports/mutation", { recursive: true, force: true });
const run = spawnSync(
  "stryker",
  [
    "run",
    "--concurrency",
    String(concurrency),
    "--incremental",
    "--incrementalFile",
    incrementalFile,
    ...(globs.length ? ["--mutate", globs.join(",")] : []),
  ],
  { stdio: "inherit" },
);
if (run.error) fail(`Stryker did not start: ${run.error.message}`);
if (run.status !== 0 || !existsSync(REPORT)) process.exit(run.status || 1);

const report: Report = JSON.parse(readFileSync(REPORT, "utf8"));
const summary = summarize(report);
const baseline: Summary | undefined = existsSync(BASELINE)
  ? JSON.parse(readFileSync(BASELINE, "utf8"))
  : undefined;
const markdown = table(
  paths.length ? { ...summary, modules: {} } : summary,
  baseline,
);

console.log(markdown);
writeFileSync("reports/mutation/summary.md", markdown);
writeFileSync(
  "reports/mutation/survivors.txt",
  `${survivors(report).join("\n")}\n`,
);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
}
if (writeBaseline) {
  writeFileSync(BASELINE, `${JSON.stringify(summary, null, 2)}\n`);
  writeFileSync(SURVIVORS, `${survivors(report).join("\n")}\n`);
}
