import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/apply-lockfile-patch.sh",
);

let repo: string;
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", env });

const patchOf = (change: () => void) => {
  change();
  git("add", "-A");
  const patch = git("diff", "--cached", "--binary", "-M");
  git("reset", "-q", "--hard");
  git("clean", "-qfd");
  const file = path.join(repo, "..", `${path.basename(repo)}.patch`);
  writeFileSync(file, patch);
  return file;
};

const apply = (patch: string) =>
  spawnSync("bash", [SCRIPT, patch], { cwd: repo, encoding: "utf8", env });

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), "lockfile-patch-"));
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");
  writeFileSync(path.join(repo, "pnpm-lock.yaml"), "a\n");
  writeFileSync(path.join(repo, "package.json"), "{}\n");
  execFileSync("mkdir", ["-p", ".github/workflows"], { cwd: repo });
  writeFileSync(path.join(repo, ".github/workflows/ci.yaml"), "on: push\n");
  git("add", "-A");
  git("commit", "-qm", "init");
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

it("applies a patch that only edits the lockfile", () => {
  const patch = patchOf(() =>
    writeFileSync(path.join(repo, "pnpm-lock.yaml"), "b\n"),
  );
  expect(apply(patch).status).toBe(0);
  expect(git("status", "--porcelain")).toBe(" M pnpm-lock.yaml\n");
});

it("rejects a patch that edits another file", () => {
  const patch = patchOf(() =>
    writeFileSync(path.join(repo, ".github/workflows/ci.yaml"), "on: pr\n"),
  );
  expect(apply(patch).status).toBe(1);
});

it("rejects a rename onto an allowed path", () => {
  const patch = patchOf(() => {
    git("rm", "-q", "package.json");
    git("mv", ".github/workflows/ci.yaml", "package.json");
  });
  const result = apply(patch);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("ci.yaml");
});

it("rejects a new file", () => {
  const patch = patchOf(() =>
    writeFileSync(path.join(repo, "services-redirect-hook.js"), "x\n"),
  );
  expect(apply(patch).status).toBe(1);
});

it("rejects turning the lockfile into a symlink", () => {
  const patch = patchOf(() => {
    rmSync(path.join(repo, "pnpm-lock.yaml"));
    execFileSync("ln", ["-s", "/etc/passwd", "pnpm-lock.yaml"], { cwd: repo });
  });
  expect(apply(patch).status).toBe(1);
});
