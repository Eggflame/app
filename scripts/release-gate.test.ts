import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { touchesMoney } from "./release";
import { changedFiles } from "./release-gate";

const repos: string[] = [];
afterEach(() => {
  for (const repo of repos.splice(0)) rmSync(repo, { recursive: true });
});

const repo = () => {
  const dir = mkdtempSync(join(tmpdir(), "release-scope-"));
  repos.push(dir);
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@t", ...args],
      {
        cwd: dir,
        encoding: "utf8",
      },
    ).trim();
  git("init", "--quiet");
  return { dir, git };
};

describe("changedFiles", () => {
  it("A release that moves a file out of a money path still waits for an approval.", () => {
    const { dir, git } = repo();
    mkdirSync(join(dir, "src/features/payouts"), { recursive: true });
    mkdirSync(join(dir, "src/features/other"), { recursive: true });
    writeFileSync(
      join(dir, "src/features/payouts/transfer.ts"),
      "export const a = 1;\n".repeat(20),
    );
    git("add", "-A");
    git("commit", "--quiet", "-m", "base");
    const base = git("rev-parse", "HEAD");
    renameSync(
      join(dir, "src/features/payouts/transfer.ts"),
      join(dir, "src/features/other/transfer.ts"),
    );
    writeFileSync(
      join(dir, "src/features/other/transfer.ts"),
      `${"export const a = 1;\n".repeat(20)}export const b = 2;\n`,
    );
    git("add", "-A");
    git("commit", "--quiet", "-m", "move");

    const files = changedFiles(base, git("rev-parse", "HEAD"), dir);

    expect(files.sort()).toEqual([
      "src/features/other/transfer.ts",
      "src/features/payouts/transfer.ts",
    ]);
    expect(touchesMoney(files)).toBe(true);
  });
});
