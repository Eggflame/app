import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sourceFingerprint } from "./fingerprint";

let root: string;

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" });

const write = (file: string, content: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), content);
};

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "fingerprint-test-"));
  git("init", "--quiet");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  write(".gitignore", "ignored/\n");
  write("src/page.tsx", "one");
  write("docs/notes.md", "notes");
  git("add", "--all");
  git("commit", "--quiet", "-m", "start");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("sourceFingerprint", () => {
  it("changes on every edit of a dirty file and returns on revert", () => {
    const clean = sourceFingerprint(root);
    write("src/page.tsx", "two");
    const first = sourceFingerprint(root);
    write("src/page.tsx", "three");
    const second = sourceFingerprint(root);
    write("src/page.tsx", "one");

    expect(first).not.toBe(clean);
    expect(second).not.toBe(first);
    expect(sourceFingerprint(root)).toBe(clean);
  });

  it("changes for a same-size edit that keeps the file's timestamps", () => {
    git("config", "core.trustctime", "false");
    const file = path.join(root, "src/page.tsx");
    const { atime, mtime } = statSync(file);
    const index = path.join(root, ".git/index");
    const later = new Date(mtime.getTime() + 60_000);
    utimesSync(index, later, later);
    const clean = sourceFingerprint(root);
    write("src/page.tsx", "two");
    utimesSync(file, atime, mtime);

    expect(sourceFingerprint(root)).not.toBe(clean);
  });

  it("changes for a new untracked source file", () => {
    const clean = sourceFingerprint(root);
    write("src/new.tsx", "new");

    expect(sourceFingerprint(root)).not.toBe(clean);
  });

  it("stays the same when the same content is committed", () => {
    write("src/page.tsx", "two");
    const dirty = sourceFingerprint(root);
    git("commit", "--quiet", "--all", "-m", "edit");

    expect(sourceFingerprint(root)).toBe(dirty);
  });

  it("ignores docs, tests, Markdown and git-ignored files", () => {
    const clean = sourceFingerprint(root);
    write("docs/notes.md", "more notes");
    write("tests/e2e/a.spec.ts", "spec");
    write("README.md", "readme");
    write("ignored/cache.bin", "cache");

    expect(sourceFingerprint(root)).toBe(clean);
  });

  it("leaves the real index untouched", () => {
    write("src/page.tsx", "two");
    sourceFingerprint(root);

    expect(git("status", "--porcelain")).toBe(" M src/page.tsx\n");
  });
});
