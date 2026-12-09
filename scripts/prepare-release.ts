import { execFileSync, spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import {
  deploySource,
  draftArgs,
  isHotfixBranch,
  type Job,
  pickBase,
  pickVersion,
  productionChanges,
  publishedVersions,
  type Release,
  type Run,
  refuseUnhealthy,
  refuseUnverified,
  verified,
} from "./release";

const LOGIN_URL = "https://app.eggflame.com/login";
const EVENTS_FILE = "src/config/stripe-webhook-events.ts";

const exec = (command: string, args: string[]) =>
  execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  }).trim();

const git = (...args: string[]) => exec("git", args);
const gh = (...args: string[]) => exec("gh", args);

const listReleases = (): Release[] =>
  JSON.parse(
    gh("release", "list", "--limit", "200", "--json", "tagName,isDraft"),
  );

const listRuns = (workflow: string, ...filters: string[]): Run[] =>
  JSON.parse(
    gh(
      "run",
      "list",
      "--workflow",
      workflow,
      ...filters,
      "--json",
      "databaseId,headSha,status,conclusion",
    ),
  );

const jobsOf = (run: Run): Job[] =>
  JSON.parse(gh("run", "view", `${run.databaseId}`, "--json", "jobs")).jobs;

const productionRuns = (tag: string) =>
  listRuns("production.yaml", "--branch", tag);

const appChanged = (from: string, to: string) =>
  execFileSync("bash", [".github/scripts/changed-paths.sh"], {
    encoding: "utf8",
    input: `${git("diff", "--no-renames", "--name-only", from, to)}\n`,
  }).includes("app_deploy=true");

const firstVerified = (commits: string[]) => {
  const runs = listRuns(
    "devserver.yaml",
    "--branch",
    "main",
    "--event",
    "push",
    "--limit",
    "300",
  );
  return commits.find((sha) =>
    runs
      .filter((run) => run.headSha === sha && run.status === "completed")
      .some((run) => verified({ ...run, jobs: jobsOf(run) })),
  );
};

const section = (title: string, lines: string[]) =>
  console.log(
    `\n## ${title}\n${(lines.length ? lines : ["none"]).map((line) => `- ${line}`).join("\n")}`,
  );

const prepare = (options: {
  target: string;
  base?: string;
  version?: string;
  dryRun: boolean;
}) => {
  git("fetch", "--quiet", "--tags", "origin");

  const hotfixBranch = isHotfixBranch(options.target)
    ? options.target
    : undefined;
  const sha = git(
    "rev-parse",
    "--verify",
    `${hotfixBranch ? `origin/${hotfixBranch}` : options.target}^{commit}`,
  );
  if (!hotfixBranch) git("merge-base", "--is-ancestor", sha, "origin/main");

  const releases = listReleases();
  const base = options.base ?? pickBase(releases, productionRuns);
  if (!publishedVersions(releases).includes(base)) {
    throw new Error(`${base} is not a published release.`);
  }
  if (hotfixBranch) git("merge-base", "--is-ancestor", base, sha);

  const commits = git("log", "--format=%H", `${base}..${sha}`)
    .split("\n")
    .filter(Boolean);
  if (commits.length === 0) {
    throw new Error(`Nothing to release: ${sha} holds nothing past ${base}.`);
  }

  if (!hotfixBranch) {
    const later = git("log", "--format=%H", "--reverse", `${sha}..origin/main`)
      .split("\n")
      .filter(Boolean);
    const runs = listRuns(
      "devserver.yaml",
      "--branch",
      "main",
      "--event",
      "push",
      "--limit",
      "300",
    )
      .filter((run) => commits.includes(run.headSha))
      .map((run) => ({ ...run, jobs: jobsOf(run) }));
    refuseUnhealthy(commits, runs);
    refuseUnverified({
      commits,
      base: git("rev-parse", `${base}^{commit}`),
      pushRuns: runs,
      appChanged,
      laterVerified: () => firstVerified(later),
    });
  }

  const version = pickVersion({
    releases,
    tags: git("tag", "--list", "v*").split("\n"),
    hotfixBranch,
    requested: options.version,
  });

  const diff = (...args: string[]) => git("diff", base, sha, ...args);
  const sources = [
    "--",
    "src",
    "services",
    ":(exclude)*.test.ts",
    ":(exclude)*.test.tsx",
  ];
  const show = (ref: string, file: string) =>
    spawnSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" }).stdout;
  const changes = productionChanges({
    envExampleDiff: diff("--", "env.example", "services/redirect/env.example"),
    sourceDiff: diff(...sources),
    baseReads: spawnSync(
      "git",
      ["grep", "-h", "process\\.env", base, ...sources],
      { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ).stdout,
    scripts: diff(
      "--name-status",
      "--no-renames",
      "--diff-filter=AM",
      "--",
      "src/scripts",
    ),
    packageJson: show(sha, "package.json"),
    baseEvents: show(base, EVENTS_FILE),
    events: show(sha, EVENTS_FILE),
    files: diff("--name-only").split("\n"),
  });

  console.log(`# Release ${version}`);
  console.log(`\ncommit  ${sha}\nbase    ${base} (what production runs)`);
  console.log(`diff    ${diff("--shortstat")}`);
  section(
    "Commits",
    git("log", "--format=%h %s", `${base}..${sha}`).split("\n"),
  );
  section(
    "Runs of the commit",
    JSON.parse(
      gh(
        "run",
        "list",
        "--commit",
        sha,
        "--json",
        "workflowName,event,status,conclusion,url",
      ),
    ).map(
      (run: Record<string, string>) =>
        `${run.workflowName} (${run.event}): ${run.conclusion || run.status} ${run.url}`,
    ),
  );
  section("Run on the production database before publishing", [
    "pnpm script:check-references",
    "pnpm script:check-webhook-events (with the production Stripe key)",
  ]);
  section("New or changed scripts", changes.scripts);
  section("New environment variables and secrets", changes.env);
  section("New Stripe webhook events", changes.addedEvents);
  section("Removed Stripe webhook events", changes.removedEvents);
  section(
    "Read these diffs for production settings to change",
    changes.infrastructure,
  );

  const args = draftArgs({ version, sha, base, hotfixBranch });
  if (options.dryRun) {
    console.log(
      `\nDry run, no draft created. To draft this commit:\npnpm release:prepare --target ${hotfixBranch ?? sha}${options.base ? ` --base ${base}` : ""}${options.version ? ` --version ${version}` : ""}`,
    );
    return;
  }
  gh(...args);
  const draft = JSON.parse(
    gh("release", "view", version, "--json", "url,body"),
  );
  console.log(`\n## Draft release\n${draft.url}\n\n${draft.body}`);
};

const check = async (requested?: string) => {
  const tag = requested ?? publishedVersions(listReleases())[0];
  const [run] = productionRuns(tag);
  if (!run) throw new Error(`No production run for ${tag}.`);
  if (run.status !== "completed") {
    spawnSync("gh", ["run", "watch", `${run.databaseId}`, "--exit-status"], {
      stdio: "inherit",
    });
  }
  const jobs = jobsOf(run);
  console.log(`# Deploy of ${tag} (run ${run.databaseId})`);
  section(
    "Jobs",
    jobs.map(
      (job) =>
        `${job.name}: ${job.conclusion}${job.name.endsWith("/ deploy") && job.conclusion === "success" ? `, ${deploySource(job)}` : ""}`,
    ),
  );
  const { status } = await fetch(LOGIN_URL, {
    method: "HEAD",
    redirect: "manual",
  });
  section("Health", [`${LOGIN_URL} answers ${status}`]);
  if (status !== 200 || jobs.some((job) => job.conclusion !== "success")) {
    process.exitCode = 1;
  }
};

const main = async () => {
  const { values } = parseArgs({
    options: {
      target: { type: "string", default: "origin/main" },
      base: { type: "string" },
      version: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      check: { type: "boolean", default: false },
    },
  });
  if (values.check) return check(values.version);
  prepare({ ...values, dryRun: values["dry-run"] });
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
