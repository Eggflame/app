import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { linkedWorktreeBlock, portBlockFor } from "./sandbox";

const paths = Array.from(
  { length: 200 },
  (_, index) => `/work/eggflame/worktree-${index}`,
);

describe("portBlockFor", () => {
  it("gives the same block for the same path", () => {
    expect(portBlockFor(paths[0])).toBe(portBlockFor(paths[0]));
  });

  it("stays a multiple of 20 below the ephemeral port range", () => {
    for (const root of paths) {
      const block = portBlockFor(root);
      expect(block % 20).toBe(0);
      expect(block).toBeGreaterThanOrEqual(20_000);
      expect(block).toBeLessThanOrEqual(47_980);
    }
  });

  it("keeps the e2e ports and the sandbox ports of one block apart", () => {
    const e2e = [0, 1, 2, 3];
    const sandbox = [10, 11, 12, 13];
    expect(e2e.filter((offset) => sandbox.includes(offset))).toEqual([]);
    expect(Math.max(...sandbox)).toBeLessThan(20);
  });

  it("spreads different paths over different blocks", () => {
    expect(new Set(paths.map(portBlockFor)).size).toBeGreaterThan(100);
  });
});

describe("linkedWorktreeBlock", () => {
  const makeRoot = () => mkdtempSync(path.join(tmpdir(), "sandbox-ports-"));

  it("gives no block when .git is a directory", () => {
    const root = makeRoot();
    mkdirSync(path.join(root, ".git"));
    expect(linkedWorktreeBlock(root)).toBeUndefined();
  });

  it("gives no block when there is no .git", () => {
    expect(linkedWorktreeBlock(makeRoot())).toBeUndefined();
  });

  it("gives a block when .git is a file", () => {
    const root = makeRoot();
    writeFileSync(path.join(root, ".git"), "gitdir: /elsewhere");
    expect(linkedWorktreeBlock(root)).toBe(portBlockFor(root));
  });
});
