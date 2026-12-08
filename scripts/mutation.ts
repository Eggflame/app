import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import {
  type Report,
  type Summary,
  summarize,
  survivors,
  table,
} from "./mutation-report";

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

if (
  process.env.GITHUB_ACTIONS !== "true" &&
  statSync(".git", { throwIfNoEntry: false })?.isFile() !== true
) {
  fail(
    "Mutation testing edits source files in place. Run it in a linked git worktree (git worktree add), not in the main checkout.",
  );
}
if (writeBaseline && paths.length > 0) {
  fail("The baseline covers the default set. Remove the paths.");
}

const globs = paths.flatMap((path) => {
  const found = statSync(path, { throwIfNoEntry: false });
  if (!found) fail(`No such path: ${path}`);
  if (!found?.isDirectory()) return [path];
  const dir = path.replace(/\/+$/, "");
  return [
    `${dir}/**/*.ts`,
    `!${dir}/**/*.test.ts`,
    `!${dir}/**/components/**`,
    `!${dir}/**/__mocks__/**`,
  ];
});

rmSync("reports/mutation", { recursive: true, force: true });
const run = spawnSync(
  "stryker",
  ["run", ...(globs.length ? ["--mutate", globs.join(",")] : [])],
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
