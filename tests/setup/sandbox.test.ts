import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SANDBOX_APP_PORT,
  SANDBOX_FAKE_PORT,
  SANDBOX_SHORT_LINK_PORT,
} from "../sandbox/env";
import {
  APP_PORT,
  DATABASE_URL,
  FAKE_PORT,
  linkedWorktreeBlock,
  MAX_WORKERS,
  MONGO_DB_NAME,
  MONGO_PORT,
  PORT_BLOCK,
  portBlockFor,
  SHORT_LINK_PORT,
  stackFor,
  worktreeHash,
} from "./sandbox";

const paths = Array.from(
  { length: 200 },
  (_, index) => `/work/eggflame/worktree-${index}`,
);

describe("portBlockFor", () => {
  it("gives the same block for the same path", () => {
    expect(portBlockFor(paths[0])).toBe(portBlockFor(paths[0]));
  });

  it("stays a multiple of 20 in the Eggflame half, below the ephemeral port range", () => {
    for (const root of paths) {
      const block = portBlockFor(root);
      expect(block % 20).toBe(0);
      expect(block).toBeGreaterThanOrEqual(20_000);
      expect(block).toBeLessThanOrEqual(33_980);
    }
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

describe("stackFor", () => {
  const portsOf = (stack: ReturnType<typeof stackFor>) => [
    stack.appPort,
    stack.fakePort,
    stack.shortLinkPort,
  ];

  it("gives every worker and the sandbox app their own ports, apart from the proxy", () => {
    const stacks = Array.from({ length: MAX_WORKERS }, (_, index) =>
      stackFor(index),
    );
    const ports = [
      APP_PORT,
      ...stacks.flatMap(portsOf),
      SANDBOX_APP_PORT,
      SANDBOX_FAKE_PORT,
      SANDBOX_SHORT_LINK_PORT,
    ];
    expect(new Set(ports).size).toBe(ports.length);
    expect(ports).not.toContain(MONGO_PORT);
    if (PORT_BLOCK) {
      for (const port of ports) {
        expect(port - PORT_BLOCK).toBeGreaterThanOrEqual(0);
        expect(port - PORT_BLOCK).toBeLessThan(20);
      }
    }
  });

  it("keeps worker 0 on the ports and database the sandbox seed overrides", () => {
    expect(stackFor(0)).toMatchObject({
      fakePort: FAKE_PORT,
      shortLinkPort: SHORT_LINK_PORT,
      dbName: MONGO_DB_NAME,
      databaseUrl: DATABASE_URL,
    });
  });

  it("gives every worker its own database, apart from other worktrees on the shared MongoDB", () => {
    const names = Array.from(
      { length: MAX_WORKERS },
      (_, index) => stackFor(index).dbName,
    );
    expect(new Set(names).size).toBe(MAX_WORKERS);
    for (const name of names) {
      expect(name).toContain(worktreeHash(path.resolve(__dirname, "../..")));
    }
  });
});
