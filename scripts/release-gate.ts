import { execFileSync, spawnSync } from "node:child_process";
import {
  type Job,
  type Release,
  type Run,
  refuseUnverified,
  verified,
} from "./release";

const exec = (command: string, args: string[]) =>
  execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  }).trim();

export const git = (...args: string[]) => exec("git", args);

/** The files changed between two commits. A rename lists both paths, so moving a file out of a money path still counts as a change there. */
export const changedFiles = (from: string, to: string, cwd?: string) =>
  execFileSync("git", ["diff", "--no-renames", "--name-only", from, to], {
    encoding: "utf8",
    cwd,
  })
    .split("\n")
    .filter(Boolean);
export const gh = (...args: string[]) => exec("gh", args);

export const isOnMain = (sha: string) => {
  const { status } = spawnSync("git", [
    "merge-base",
    "--is-ancestor",
    sha,
    "origin/main",
  ]);
  if (status === 0) return true;
  if (status === 1) return false;
  throw new Error(`Could not tell whether ${sha} is on main.`);
};

export const listReleases = (): Release[] =>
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

export const jobsOf = (run: Run): Job[] =>
  JSON.parse(gh("run", "view", `${run.databaseId}`, "--json", "jobs")).jobs;

export const productionRuns = (tag: string) =>
  listRuns("production.yaml", "--branch", tag);

const pushRuns = () =>
  listRuns(
    "devserver.yaml",
    "--branch",
    "main",
    "--event",
    "push",
    "--limit",
    "300",
  );

export const devserverPushRuns = (commits: string[]) =>
  pushRuns()
    .filter((run) => commits.includes(run.headSha))
    .map((run) => ({ ...run, jobs: jobsOf(run) }));

const appChanged = (from: string, to: string) =>
  execFileSync("bash", [".github/scripts/changed-paths.sh"], {
    encoding: "utf8",
    input: `${git("diff", "--no-renames", "--name-only", from, to)}\n`,
  }).includes("app_deploy=true");

const firstVerified = (commits: string[]) => {
  const runs = pushRuns();
  return commits.find((sha) =>
    runs
      .filter((run) => run.headSha === sha && run.status === "completed")
      .some((run) => verified({ ...run, jobs: jobsOf(run) })),
  );
};

export const refuseUnverifiedSince = (
  commits: string[],
  base: string,
  runs: ReturnType<typeof devserverPushRuns>,
) => {
  const later = git(
    "log",
    "--format=%H",
    "--reverse",
    `${commits[0]}..origin/main`,
  )
    .split("\n")
    .filter(Boolean);
  refuseUnverified({
    commits,
    base,
    pushRuns: runs,
    appChanged,
    laterVerified: () => firstVerified(later),
  });
};
