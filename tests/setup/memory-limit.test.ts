import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import {
  acquireMemory,
  HELD_ENV,
  type LimitOptions,
  parseVmStat,
  sumTreeRss,
  waitsForMemory,
} from "./memory-limit";

const GB = 1024 ** 3;
const newDir = () => mkdtempSync(path.join(tmpdir(), "memory-limit-test-"));
const deadPid = () => spawnSync("true").pid as number;

const machine = (free: number, rss = 0) => ({
  dir: newDir(),
  pollMs: 5,
  reserve: 4 * GB,
  freeMemory: () => free,
  treeRss: () => rss,
});

const acquire = (estimate: number, options: LimitOptions) =>
  acquireMemory(estimate, { env: {}, ...options });

const settled = async (promise: Promise<unknown>) => {
  let done = false;
  void promise.then(() => {
    done = true;
  });
  await delay(50);
  return done;
};

describe("acquireMemory", () => {
  it("starts a run when free memory less the reserve covers its estimate", async () => {
    const options = machine(10 * GB);
    await acquire(2 * GB, options);

    const second = acquire(3 * GB, { ...options, pid: process.ppid });

    expect(await settled(second)).toBe(true);
  });

  it("makes a run wait while memory is short, then starts it once the holder exits", async () => {
    const options = machine(6 * GB);
    const release = await acquire(2 * GB, options);
    const messages: string[] = [];

    const second = acquire(2.6 * GB, {
      ...options,
      pid: process.ppid,
      onWait: (message) => messages.push(message),
    });

    expect(await settled(second)).toBe(false);
    expect(messages).toEqual([
      "waiting for memory: needs 2.6 GB, 0.0 GB free after a 4.0 GB reserve and 1 heavy run(s) already running",
    ]);
    expect(waitsForMemory(process.ppid, options)).toBe(true);

    release();
    expect(await settled(second)).toBe(true);
    expect(waitsForMemory(process.ppid, options)).toBe(false);
  });

  it("counts what an admitted run has yet to claim, not what it already uses", async () => {
    const options = machine(9 * GB, 2 * GB);
    await acquire(3 * GB, options);

    const second = acquire(4 * GB, { ...options, pid: process.ppid });

    expect(await settled(second)).toBe(true);
  });

  it("starts a run at once when no other run holds memory, however little is free", async () => {
    const options = machine(1 * GB);

    expect(await settled(acquire(7.8 * GB, options))).toBe(true);
  });

  it("frees the memory of a holder whose process died", async () => {
    const options = machine(6 * GB);
    const dead = deadPid();
    for (const [pid, estimate] of [
      [process.ppid, 0],
      [dead, 4 * GB],
    ]) {
      writeFileSync(
        path.join(options.dir, `${pid}.run`),
        JSON.stringify({ pid, estimate, since: 0 }),
      );
    }

    expect(await settled(acquire(2 * GB, options))).toBe(true);
    expect(existsSync(path.join(options.dir, `${dead}.run`))).toBe(false);
  });

  it("starts runs in the order they asked", async () => {
    const options = machine(6 * GB);
    writeFileSync(
      path.join(options.dir, `${process.ppid}.wait`),
      JSON.stringify({ pid: process.ppid, estimate: 1 * GB, since: 0 }),
    );

    const later = acquire(1 * GB, options);
    expect(await settled(later)).toBe(false);

    rmSync(path.join(options.dir, `${process.ppid}.wait`));
    expect(await settled(later)).toBe(true);
  });

  it("does not admit while another process holds the lock", async () => {
    const options = machine(10 * GB);
    mkdirSync(path.join(options.dir, "admit.lock"));

    const run = acquire(1 * GB, options);
    expect(await settled(run)).toBe(false);

    rmSync(path.join(options.dir, "admit.lock"), { recursive: true });
    expect(await settled(run)).toBe(true);
  });

  it("passes a nested run and a CI run straight through", async () => {
    const options = machine(0);
    await acquire(4 * GB, { ...options, pid: process.ppid });

    for (const env of [{ CI: "true" }, { [HELD_ENV]: "1" }]) {
      expect(await settled(acquireMemory(8 * GB, { ...options, env }))).toBe(
        true,
      );
    }
    expect(existsSync(path.join(options.dir, `${process.pid}.run`))).toBe(
      false,
    );
  });

  it("marks its process tree as holding memory until it releases", async () => {
    const env: Record<string, string | undefined> = {};
    const release = await acquireMemory(1 * GB, { ...machine(10 * GB), env });
    expect(env[HELD_ENV]).toBe(String(process.pid));

    release();
    expect(env[HELD_ENV]).toBeUndefined();
  });
});

describe("parseVmStat", () => {
  it("adds free, inactive and speculative pages", () => {
    const output = [
      "Mach Virtual Memory Statistics: (page size of 16384 bytes)",
      "Pages free:                                   224219.",
      "Pages active:                                 160919.",
      "Pages inactive:                               218612.",
      "Pages speculative:                               366.",
      "Pages wired down:                             141391.",
    ].join("\n");

    expect(parseVmStat(output)).toBe((224219 + 218612 + 366) * 16384);
  });
});

describe("sumTreeRss", () => {
  it("sums the resident memory of a process and all its descendants", () => {
    const ps = [
      "  1     0  999",
      " 10     1  100",
      " 11    10  200",
      " 12     1  400",
      " 13    11   50",
    ].join("\n");

    expect(sumTreeRss(ps, 10)).toBe((100 + 200 + 50) * 1024);
  });
});
