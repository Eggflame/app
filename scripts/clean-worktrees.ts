import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  BUILD_OUTPUT,
  judge,
  type PullRequest,
  parseWorktrees,
} from "./worktrees";

const git = (cwd: string, args: string[]) =>
  spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
  });

const processDirectories = () => {
  const result = spawnSync("lsof", ["-d", "cwd", "-Fn"], { encoding: "utf8" });
  if (result.error || !result.stdout) {
    throw new Error("lsof failed, so busy worktrees cannot be told apart");
  }
  return result.stdout
    .split("\n")
    .filter((line) => line.startsWith("n"))
    .map((line) => line.slice(1));
};

const isInside = (dir: string, root: string) =>
  dir === root || dir.startsWith(`${root}${path.sep}`);

const loadPullRequests = (cwd: string): PullRequest[] => {
  const fetched = git(cwd, ["fetch", "--quiet", "origin", "main"]);
  if (fetched.status !== 0) throw new Error("git fetch origin main failed");
  const output = execFileSync(
    "gh",
    [
      "pr",
      "list",
      "--state",
      "all",
      "--limit",
      "2000",
      "--json",
      "headRefName,headRefOid,state",
    ],
    { cwd, encoding: "utf8" },
  );
  return JSON.parse(output);
};

const sizeOf = (dirs: string[]) => {
  const existing = dirs.filter((dir) => existsSync(dir));
  if (existing.length === 0) return 0;
  const result = spawnSync("du", ["-sk", ...existing], { encoding: "utf8" });
  return result.stdout
    .split("\n")
    .reduce((sum, line) => sum + (Number.parseInt(line, 10) || 0), 0);
};

const gigabytes = (kilobytes: number) =>
  `${(kilobytes / 1024 / 1024).toFixed(1)} GB`;

const run = () => {
  const { values } = parseArgs({
    options: {
      apply: { type: "boolean", default: false },
      "build-output": { type: "boolean", default: false },
    },
  });

  const self = git(process.cwd(), [
    "rev-parse",
    "--show-toplevel",
  ]).stdout.trim();
  const worktrees = parseWorktrees(
    git(self, ["worktree", "list", "--porcelain"]).stdout,
  );
  const main = worktrees[0]?.path ?? self;
  const cwds = processDirectories();

  let prs: PullRequest[] | undefined;
  let freed = 0;
  for (const worktree of worktrees) {
    const busy = cwds.some((dir) => isInside(dir, worktree.path));
    const output = BUILD_OUTPUT.map((dir) => path.join(worktree.path, dir));

    if (values["build-output"]) {
      if (worktree.path === main || worktree.path === self || busy) continue;
      const size = sizeOf(output);
      if (size === 0) continue;
      freed += size;
      console.log(`build output  ${gigabytes(size)}  ${worktree.path}`);
      if (values.apply) {
        for (const dir of output) rmSync(dir, { recursive: true, force: true });
      }
      continue;
    }

    prs ??= loadPullRequests(self);
    const status = git(worktree.path, ["status", "--porcelain"]);
    const verdict = judge(
      worktree,
      {
        busy,
        dirty: status.status !== 0 || status.stdout.trim() !== "",
        inMain:
          git(worktree.path, [
            "merge-base",
            "--is-ancestor",
            "HEAD",
            "origin/main",
          ]).status === 0,
        pullRequests: prs,
      },
      { main, self },
    );
    if (!verdict.remove) {
      console.log(`keep    ${verdict.reason.padEnd(20)}  ${worktree.path}`);
      continue;
    }
    const size = sizeOf([worktree.path]);
    freed += size;
    console.log(`remove  ${gigabytes(size).padEnd(20)}  ${worktree.path}`);
    if (values.apply) {
      const removed = git(main, ["worktree", "remove", worktree.path]);
      if (removed.status !== 0) {
        console.error(`  could not remove: ${removed.stderr.trim()}`);
        continue;
      }
      if (worktree.branch) git(main, ["branch", "-D", worktree.branch]);
    }
  }

  if (values.apply) git(main, ["worktree", "prune"]);
  console.log(
    `\n${values.apply ? "Freed" : "Would free"} ${gigabytes(freed)}.${values.apply ? "" : " Run again with --apply to delete."}`,
  );
};

run();
