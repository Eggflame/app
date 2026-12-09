import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { describe, expect, it } from "vitest";
import { emptyDatabase } from "./empty-database";
import { sandboxDbNameFor } from "./env";
import {
  acquireLease,
  ensureSharedMongo,
  idleExpired,
  liveLeases,
  readSharedMongo,
} from "./shared-mongo";

const newDir = () => mkdtempSync(path.join(tmpdir(), "shared-mongo-test-"));

describe("sandboxDbNameFor", () => {
  it("gives each worktree its own database", () => {
    const names = ["/a/app", "/b/app", "/a/app2"].map(sandboxDbNameFor);
    expect(new Set(names).size).toBe(3);
    for (const name of names) expect(name.length).toBeLessThan(64);
  });
});

describe("leases", () => {
  it("counts a live owner and drops a dead one", () => {
    const dir = newDir();
    const release = acquireLease(process.pid, { dir });
    acquireLease(2 ** 22 + 12345, { dir });
    expect(liveLeases({ dir })).toBe(1);
    release();
    expect(liveLeases({ dir })).toBe(0);
  });

  it("expires only when nobody holds a lease for the idle time", () => {
    expect(idleExpired(0, 1000, 1000, 0)).toBe(true);
    expect(idleExpired(0, 999, 1000, 0)).toBe(false);
    expect(idleExpired(0, 5000, 1000, 1)).toBe(false);
  });
});

describe("reset", () => {
  it("empties only its own database on a shared MongoDB", async () => {
    const server = await MongoMemoryServer.create();
    const client = new MongoClient(server.getUri());
    try {
      const mine = `${server.getUri()}${sandboxDbNameFor("/a")}`;
      const theirs = `${server.getUri()}${sandboxDbNameFor("/b")}`;
      for (const url of [mine, theirs]) {
        await client
          .db(new URL(url).pathname.slice(1))
          .collection("brands")
          .insertOne({ n: 1 });
      }
      await emptyDatabase(mine);
      const count = (url: string) =>
        client
          .db(new URL(url).pathname.slice(1))
          .collection("brands")
          .countDocuments();
      expect(await count(mine)).toBe(0);
      expect(await count(theirs)).toBe(1);
    } finally {
      await client.close();
      await server.stop();
    }
  }, 60_000);
});

describe("shared MongoDB process", () => {
  it("starts once for two sandboxes, survives the first, and stops after the last leaves and the idle time passes", async () => {
    const dir = newDir();
    const port = 19000 + Math.floor(Math.random() * 900);
    const env = { ...process.env, SANDBOX_MONGO_IDLE_MINUTES: "0.01" };
    const releaseFirst = acquireLease(process.pid, { dir });
    await ensureSharedMongo(port, { dir, env });
    const releaseSecond = acquireLease(process.ppid, { dir });
    await ensureSharedMongo(port, { dir, env });

    const state = readSharedMongo({ dir });
    expect(state?.port).toBe(port);
    const pid = state?.pid as number;

    releaseFirst();
    await delay(1_200);
    expect(readSharedMongo({ dir })?.pid).toBe(pid);

    releaseSecond();
    const deadline = Date.now() + 30_000;
    while (readSharedMongo({ dir }) && Date.now() < deadline) await delay(100);
    expect(readSharedMongo({ dir })).toBeUndefined();
  }, 180_000);
});
