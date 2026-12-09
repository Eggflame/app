import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  type Failure,
  formatFailures,
  type PlaywrightReport,
  parseArgs,
  playwrightFailures,
  runIdOf,
  verdict,
  vitestFailures,
} from "./agent-checks-report";

const WORKFLOW = "agent-checks.yaml";
const POLL_MS = 15_000;
const ROOT = resolve(import.meta.dirname, "..");
const CI_ROOT = "/home/runner/work/app/app";

const fail = (message: string): never => {
  console.error(message);
  process.exit(2);
};

const run = (command: string, args: string[]) =>
  execFileSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const gh = (...args: string[]) => run("gh", args);
const git = (...args: string[]) => run("git", args);

const parsed = parseArgs(process.argv.slice(2), (path) =>
  existsSync(join(ROOT, path)),
);
if ("error" in parsed) {
  fail(
    `${parsed.error}\n\nusage: pnpm test:ci integration [-u] [--runs <n>] [tests/integration/<file>...]\n       pnpm test:ci e2e [tests/e2e/<spec>...]\n       pnpm test:ci shots [--persona admin|brand|creator] <route>...`,
  );
}
const { suite, persona, targets, update, runs } = parsed as Exclude<
  typeof parsed,
  { error: string }
>;

const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (branch === "HEAD") fail("Check out a branch first. CI runs a branch.");
const sha = git("rev-parse", "HEAD");
const remote = git("ls-remote", "origin", `refs/heads/${branch}`).split(
  /\s/,
)[0];
if (remote !== sha) {
  fail(
    `CI tests the pushed commit, and origin/${branch} is ${remote || "missing"}, not HEAD ${sha.slice(0, 7)}. Push first: git push -u origin ${branch}`,
  );
}
if (git("status", "--porcelain")) {
  console.error(
    `Uncommitted changes stay out of this run. It tests ${sha.slice(0, 7)}.`,
  );
}

const dispatch = spawnSync(
  "gh",
  [
    "workflow",
    "run",
    WORKFLOW,
    "--ref",
    branch,
    "-f",
    `suite=${suite}`,
    "-f",
    `sha=${sha}`,
    "-f",
    `targets=${targets.join(" ")}`,
    "-f",
    `persona=${persona}`,
    "-f",
    `update_goldens=${update}`,
    "-f",
    `model_runs=${runs}`,
  ],
  { cwd: ROOT, encoding: "utf8" },
);
const runId = runIdOf(`${dispatch.stdout}${dispatch.stderr}`);
if (dispatch.status !== 0 || !runId) {
  fail(`Could not start ${WORKFLOW}.\n${dispatch.stdout}${dispatch.stderr}`);
}
const repo = gh(
  "repo",
  "view",
  "--json",
  "nameWithOwner",
  "-q",
  ".nameWithOwner",
);
const runUrl = `https://github.com/${repo}/actions/runs/${runId}`;
console.log(`${suite} on ${branch} at ${sha.slice(0, 7)}: ${runUrl}`);

const sleep = (ms: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const view = () =>
  JSON.parse(
    gh("run", "view", runId as string, "--json", "status,conclusion,jobs"),
  ) as {
    status: string;
    conclusion: string;
    jobs: { name: string; conclusion: string }[];
  };

const DEADLINE_MS = 60 * 60_000;
const viewSafely = () => {
  try {
    return view();
  } catch {
    return undefined;
  }
};
let status = "";
let state = viewSafely();
const startedAt = Date.now();
while (state?.status !== "completed") {
  if (Date.now() - startedAt > DEADLINE_MS) {
    fail(`The run did not finish in 60 minutes: ${runUrl}`);
  }
  if (state && state.status !== status) {
    status = state.status;
    console.log(`${status}…`);
  }
  sleep(POLL_MS);
  state = viewSafely();
}
const conclusion = state.conclusion;
console.log(
  `${conclusion} after ${Math.round((Date.now() - startedAt) / 1000)} s`,
);

const out = join(ROOT, "reports", "ci", String(runId));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const artifacts = JSON.parse(
  gh("api", `repos/${repo}/actions/runs/${runId}/artifacts`),
).artifacts as { id: number; name: string }[];
if (artifacts.length) {
  spawnSync("gh", ["run", "download", runId as string, "--dir", out], {
    cwd: ROOT,
    stdio: "ignore",
  });
}

const failures: Failure[] = [];
let total: number | undefined;

if (suite === "integration") {
  const file = join(out, "integration-results", "integration.json");
  if (existsSync(file)) {
    const result = vitestFailures(
      JSON.parse(readFileSync(file, "utf8")),
      CI_ROOT,
    );
    failures.push(...result.failures);
    total = result.total;
  }
}

if (update) {
  const dir = join(out, "goldens");
  const target = join(ROOT, "tests/integration/golden/goldens");
  if (existsSync(dir)) {
    cpSync(dir, target, { recursive: true });
    console.log(
      `Golden files copied into ${target}. Read the diff with git diff, then commit it.`,
    );
  } else {
    console.error("The run returned no goldens.");
  }
}

if (suite === "e2e") {
  const blobs = join(out, "blobs");
  mkdirSync(blobs, { recursive: true });
  for (const dir of readdirSync(out).filter((name) =>
    name.startsWith("blob-report-"),
  )) {
    cpSync(join(out, dir), blobs, { recursive: true });
  }
  if (readdirSync(blobs).length) {
    const merged = spawnSync(
      join(ROOT, "node_modules/.bin/playwright"),
      ["merge-reports", "--reporter", "json,html", blobs],
      {
        cwd: out,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
        env: {
          ...process.env,
          PLAYWRIGHT_JSON_OUTPUT_FILE: join(out, "report.json"),
          PLAYWRIGHT_HTML_OUTPUT_DIR: join(out, "playwright-report"),
          PLAYWRIGHT_HTML_OPEN: "never",
        },
      },
    );
    const reportFile = join(out, "report.json");
    if (existsSync(reportFile)) {
      const report: PlaywrightReport = JSON.parse(
        readFileSync(reportFile, "utf8"),
      );
      const result = playwrightFailures(report);
      failures.push(...result.failures);
      total = result.total;
      console.log(
        `Report with traces and screenshots: pnpm exec playwright show-report ${join(out, "playwright-report")}`,
      );
    } else {
      console.error(`Could not merge the blob reports.\n${merged.stderr}`);
    }
  }
}

if (suite === "shots") {
  const dir = join(out, "shots");
  if (existsSync(dir)) {
    const files = readdirSync(dir).filter((name) => /\.(png|webm)$/.test(name));
    console.log(`${files.length} screenshots in ${dir}`);
    const log = join(dir, "shots.log");
    if (conclusion !== "success" && existsSync(log)) {
      const problems = readFileSync(log, "utf8").split("\nProblems:\n")[1];
      if (problems) {
        for (const line of problems.split("\n").filter(Boolean)) {
          failures.push({ test: line, message: "", files: [] });
        }
      }
    }
  }
}

if (artifacts.length) {
  console.log(`Downloaded to ${out}`);
  for (const { id, name } of artifacts) {
    console.log(`  ${name}: ${runUrl}/artifacts/${id}`);
  }
}

if (total !== undefined) {
  console.log(`${total} tests, ${failures.length} failed`);
}
if (failures.length) console.log(`\n${formatFailures(failures)}`);

const result = verdict({ suite, conclusion, total });
if (!result.ok) {
  console.error(result.reason);
  if (!failures.length) {
    const log = spawnSync(
      "gh",
      ["run", "view", runId as string, "--log-failed"],
      {
        cwd: ROOT,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
      },
    );
    const lines = log.stdout.trim().split("\n").slice(-40).join("\n");
    if (lines) console.log(`\nThe end of the failed log:\n${lines}`);
  }
  process.exit(1);
}
