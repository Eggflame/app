import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const OUTSIDE_THE_BUILD = new Set([
  ".agents",
  ".claude",
  ".github",
  "docs",
  "services",
  "tests",
]);

const affectsBuild = (name: string) =>
  !OUTSIDE_THE_BUILD.has(name) && !name.endsWith(".md");

export const sourceFingerprint = (root: string): string => {
  const scratch = mkdtempSync(path.join(tmpdir(), "sandbox-index-"));
  const index = path.join(scratch, "index");
  const git = (args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, GIT_INDEX_FILE: index, GIT_OPTIONAL_LOCKS: "0" },
    }).trim();
  try {
    const realIndex = execFileSync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-path", "index"],
      { cwd: root, encoding: "utf8" },
    ).trim();
    if (existsSync(realIndex)) {
      const { atimeMs, mtimeMs } = statSync(realIndex);
      copyFileSync(realIndex, index);
      // Git re-reads a same-size edit only if the file is not older than its index.
      // Whole seconds, rounded down: a Date can round up into the next second.
      utimesSync(index, Math.floor(atimeMs / 1000), Math.floor(mtimeMs / 1000));
    }
    git(["add", "--all"]);
    const entries = git(["ls-tree", git(["write-tree"])])
      .split("\n")
      .filter((line) => affectsBuild(line.split("\t")[1] ?? ""));
    return createHash("sha1").update(entries.join("\n")).digest("hex");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
};
