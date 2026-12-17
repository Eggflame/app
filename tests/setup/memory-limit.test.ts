import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import {
  acquireMemory,
  clearStaleLock,
  freeMemory,
  grantMemory,
  HELD_ENV,
  LIMIT_DIR,
  type LimitOptions,
  lowPriority,
  memoryPressure,
  processStart,
  RESERVE,
  settleWhenReady,
  sumTreeRss,
  waitsForMemory,
} from "./memory-limit";

const GB = 1024 ** 3;
const newDir = () => mkdtempSync(path.join(tmpdir(), "memory-limit-test-"));
const STARTED = "Mon Dec 14 09:00:00 2026";
const plenty = () => 64 * GB;
const deadPid = () => spawnSync("true").pid as number;

const machine = (free: number, rss = 0) => ({
  dir: newDir(),
  pollMs: 5,
  reserve: 4 * GB,
  freeMemory: () => free,
  pressure: () => "warn" as const,
  totalMemory: () => 16 * GB,
  treeRss: () => rss,
  startTime: () => STARTED,
});

const writeEntry = (
  dir: string,
  suffix: ".run" | ".wait",
  entry: {
    pid: number;
    estimate: number;
    started?: string;
    since?: number;
    settled?: boolean;
  },
) =>
  writeFileSync(
    path.join(dir, `${entry.pid}${suffix}`),
    JSON.stringify({ since: 0, started: STARTED, ...entry }),
  );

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
    const options = machine(7 * GB);
    const holder = await acquire(2 * GB, { ...options, freeMemory: plenty });
    const messages: string[] = [];

    const second = acquire(2.6 * GB, {
      ...options,
      pid: process.ppid,
      onWait: (message) => messages.push(message),
    });

    expect(await settled(second)).toBe(false);
    expect(messages).toEqual([
      "waiting for memory: needs 2.6 GB, 1.0 GB free after a 4.0 GB reserve and 1 heavy run(s) already running, pressure warn (EGGFLAME_MEMORY_LIMIT=off skips the limit)",
    ]);
    expect(waitsForMemory(process.ppid, options)).toBe(true);

    holder.release();
    expect(await settled(second)).toBe(true);
    expect(waitsForMemory(process.ppid, options)).toBe(false);
  });

  it("counts what an admitted run has yet to claim, not what it already uses", async () => {
    const options = machine(9 * GB, 2 * GB);
    await acquire(3 * GB, options);

    const second = acquire(4 * GB, { ...options, pid: process.ppid });

    expect(await settled(second)).toBe(true);
  });

  it("makes a lone run wait while free memory is short", async () => {
    const options = machine(4.5 * GB);

    expect(await settled(acquire(2 * GB, options))).toBe(false);
  });

  it("caps a run's need at what the machine can ever free", async () => {
    const options = machine(12 * GB);

    expect(await settled(acquire(9 * GB, options))).toBe(true);
  });

  it("makes a run wait when free memory cannot be read", async () => {
    const options = { ...machine(10 * GB), freeMemory: () => Number.NaN };

    expect(await settled(acquire(1 * GB, options))).toBe(false);
  });

  it("keeps a settled holder visible but counts none of its claim as pending", async () => {
    const options = machine(6 * GB);
    const holder = await acquire(4 * GB, { ...options, freeMemory: plenty });

    const second = acquire(2 * GB, { ...options, pid: process.ppid });
    expect(await settled(second)).toBe(false);

    holder.settle();
    expect(await settled(second)).toBe(true);
    expect(existsSync(path.join(options.dir, `${process.pid}.run`))).toBe(true);
  });

  it("counts a holder's claim again while it rebuilds", async () => {
    const options = machine(6 * GB);
    const holder = await acquire(4 * GB, { ...options, freeMemory: plenty });
    holder.settle();
    holder.unsettle();

    expect(
      await settled(acquire(2 * GB, { ...options, pid: process.ppid })),
    ).toBe(false);
  });

  it("makes an e2e run wait behind two settled sandboxes when memory is short", async () => {
    const options = machine(4.5 * GB, 3.6 * GB);
    for (const pid of [process.ppid, process.pid]) {
      const sandbox = await acquire(3.6 * GB, {
        ...options,
        pid,
        freeMemory: plenty,
      });
      sandbox.settle();
    }

    expect(
      await settled(acquire(5.4 * GB, { ...options, pid: deadPid() })),
    ).toBe(false);
  });

  it("starts a run with no other holder at once while pressure is normal", async () => {
    const messages: string[] = [];
    const options = {
      ...machine(1 * GB),
      pressure: () => "normal" as const,
      onStart: (message: string) => messages.push(message),
    };

    expect(await settled(acquire(7.8 * GB, options))).toBe(true);
    expect(messages).toEqual(["starting: no other heavy run, pressure normal"]);
  });

  it("checks memory for a run with no other holder while pressure is critical or unknown", async () => {
    for (const pressure of [() => "critical" as const, () => undefined]) {
      const options = { ...machine(4.5 * GB), pressure };
      expect(await settled(acquire(2 * GB, options))).toBe(false);
    }
  });

  it("makes a lone run wait at normal pressure when free memory cannot be read", async () => {
    const options = {
      ...machine(Number.NaN),
      pressure: () => "normal" as const,
    };

    expect(await settled(acquire(1 * GB, options))).toBe(false);
  });

  it("checks memory at normal pressure when two settled sandboxes hold it", async () => {
    const options = {
      ...machine(4.5 * GB, 3.6 * GB),
      pressure: () => "normal" as const,
    };
    for (const pid of [process.ppid, process.pid]) {
      const sandbox = await acquire(3.6 * GB, {
        ...options,
        pid,
        freeMemory: plenty,
      });
      sandbox.settle();
    }

    expect(
      await settled(acquire(5.4 * GB, { ...options, pid: deadPid() })),
    ).toBe(false);
  });

  it("starts a later run that fits while the first in line does not", async () => {
    const options = machine(7 * GB);
    writeFileSync(
      path.join(options.dir, `${process.ppid}.wait`),
      JSON.stringify({
        pid: process.ppid,
        estimate: 7.8 * GB,
        since: Date.now(),
        started: STARTED,
      }),
    );

    expect(await settled(acquire(2 * GB, options))).toBe(true);
  });

  it("stops starting later runs once the first in line has waited the backfill time and fits when the unsettled holders end", async () => {
    const options = { ...machine(8 * GB, 4 * GB), backfillMs: 60_000 };
    await acquire(4 * GB, {
      ...options,
      pid: process.ppid,
      freeMemory: plenty,
    });
    writeEntry(options.dir, ".wait", { pid: 1, estimate: 7.8 * GB });

    expect(await settled(acquire(2 * GB, options))).toBe(false);
  });

  it("starts a later run past a waiter that has waited the backfill time but cannot fit while a settled holder lives", async () => {
    const options = { ...machine(7 * GB, 3.6 * GB), backfillMs: 60_000 };
    const sandbox = await acquire(3.6 * GB, {
      ...options,
      pid: process.ppid,
      freeMemory: plenty,
    });
    sandbox.settle();
    writeEntry(options.dir, ".wait", { pid: 1, estimate: 7.8 * GB });
    const started: string[] = [];

    expect(
      await settled(
        acquire(2 * GB, {
          ...options,
          onStart: (message) => started.push(message),
        }),
      ),
    ).toBe(true);
    expect(started).toEqual([
      "starting: 3.0 GB free after a 4.0 GB reserve and 1 heavy run(s) already running; a run that needs 7.8 GB has waited over 60 s but cannot start until 1 settled run(s) end, so later runs go ahead",
    ]);
  });

  it("lets a waiter behind an unfittable head go first once it has waited the backfill time", async () => {
    const options = { ...machine(8 * GB, 2 * GB), backfillMs: 60_000 };
    const [holder, waiter] = [spawn("sleep", ["30"]), spawn("sleep", ["30"])];
    try {
      writeEntry(options.dir, ".run", {
        pid: process.ppid,
        estimate: 3.6 * GB,
        settled: true,
      });
      writeEntry(options.dir, ".run", {
        pid: holder.pid as number,
        estimate: 2 * GB,
      });
      writeEntry(options.dir, ".wait", { pid: 1, estimate: 7.8 * GB });
      writeEntry(options.dir, ".wait", {
        pid: waiter.pid as number,
        estimate: 5 * GB,
        since: 1,
      });

      expect(await settled(acquire(2 * GB, options))).toBe(false);
    } finally {
      holder.kill();
      waiter.kill();
    }
  });

  it("says why it waits once, then a short line every 30 s", async () => {
    const messages: string[] = [];
    let clock = 1_000_000;
    const run = acquire(2 * GB, {
      ...machine(4.5 * GB),
      now: () => clock,
      onWait: (message) => messages.push(message),
    });

    expect(await settled(run)).toBe(false);
    expect(messages).toEqual([
      "waiting for memory: needs 2.0 GB, 0.5 GB free after a 4.0 GB reserve and 0 heavy run(s) already running, pressure warn (EGGFLAME_MEMORY_LIMIT=off skips the limit)",
    ]);

    clock += 29_000;
    await delay(30);
    expect(messages).toHaveLength(1);

    clock += 1_000;
    await delay(30);
    clock += 30_000;
    await delay(30);
    expect(messages.slice(1)).toEqual([
      "still waiting for memory after 30 s; EGGFLAME_MEMORY_LIMIT=off skips the limit",
      "still waiting for memory after 60 s; EGGFLAME_MEMORY_LIMIT=off skips the limit",
    ]);
  });

  it("frees the memory of a holder whose process died", async () => {
    const options = machine(6 * GB);
    const dead = deadPid();
    writeEntry(options.dir, ".run", { pid: process.ppid, estimate: 0 });
    writeEntry(options.dir, ".run", { pid: dead, estimate: 4 * GB });

    expect(await settled(acquire(2 * GB, options))).toBe(true);
    expect(existsSync(path.join(options.dir, `${dead}.run`))).toBe(false);
  });

  it("frees the memory of a holder whose pid a new process reuses", async () => {
    const options = machine(6 * GB);
    writeEntry(options.dir, ".run", {
      pid: process.ppid,
      estimate: 4 * GB,
      started: "Thu Jan  1 00:00:00 1970",
    });

    expect(await settled(acquire(2 * GB, options))).toBe(true);
    expect(existsSync(path.join(options.dir, `${process.ppid}.run`))).toBe(
      false,
    );
  });

  it("starts runs in the order they asked", async () => {
    const options = machine(6 * GB);
    writeEntry(options.dir, ".wait", { pid: process.ppid, estimate: 1 * GB });

    const later = acquire(1 * GB, options);
    expect(await settled(later)).toBe(false);

    rmSync(path.join(options.dir, `${process.ppid}.wait`));
    expect(await settled(later)).toBe(true);
  });

  it("does not admit while another process holds the lock", async () => {
    const options = machine(10 * GB);
    writeFileSync(path.join(options.dir, "admit.lock"), "other");

    const run = acquire(1 * GB, options);
    expect(await settled(run)).toBe(false);

    rmSync(path.join(options.dir, "admit.lock"));
    expect(await settled(run)).toBe(true);
  });

  it("passes a nested run and a CI run straight through", async () => {
    const options = machine(0);
    await acquire(4 * GB, {
      ...options,
      pid: process.ppid,
      freeMemory: plenty,
    });

    for (const env of [{ CI: "true" }, { [HELD_ENV]: String(process.ppid) }]) {
      expect(await settled(acquireMemory(8 * GB, { ...options, env }))).toBe(
        true,
      );
    }
    expect(existsSync(path.join(options.dir, `${process.pid}.run`))).toBe(
      false,
    );
  });

  it("gives a nested run that outlives its holder its own entry at once", async () => {
    const options = machine(0);
    await acquire(4 * GB, {
      ...options,
      pid: process.ppid,
      freeMemory: plenty,
    });
    const entry = () =>
      JSON.parse(
        readFileSync(path.join(options.dir, `${process.pid}.run`), "utf8"),
      );

    const daemon = await acquireMemory(3.6 * GB, {
      ...options,
      env: { [HELD_ENV]: String(process.ppid) },
      outlivesHolder: true,
    });
    expect(entry()).toMatchObject({ estimate: 3.6 * GB });
    expect(entry().settled).toBeUndefined();

    daemon.settle();
    expect(entry().settled).toBe(true);
    daemon.release();
    expect(existsSync(path.join(options.dir, `${process.pid}.run`))).toBe(
      false,
    );
  });

  it("limits a run whose CI is not true or whose named holder holds nothing", async () => {
    for (const env of [{ CI: "false" }, { [HELD_ENV]: "1" }]) {
      const options = machine(0);
      expect(await settled(acquireMemory(1 * GB, { ...options, env }))).toBe(
        false,
      );
    }
  });

  it("marks its process tree as holding memory until it releases", async () => {
    const env: Record<string, string | undefined> = {};
    const claim = await acquireMemory(1 * GB, { ...machine(10 * GB), env });
    expect(env[HELD_ENV]).toBe(String(process.pid));

    claim.release();
    expect(env[HELD_ENV]).toBeUndefined();
  });
});

describe("acquireMemory with sandboxes and e2e runs", () => {
  it("counts a holder's descendant that holds its own entry only once", async () => {
    const options = machine(10 * GB);
    const daemon = spawn("sleep", ["30"]);
    const [e2e, sandbox] = [process.ppid, daemon.pid as number];
    try {
      writeEntry(options.dir, ".run", { pid: e2e, estimate: 4.5 * GB });
      writeEntry(options.dir, ".run", { pid: sandbox, estimate: 3.7 * GB });
      const ps = [
        `${e2e} 1 ${1024 ** 2}`,
        `${sandbox} ${e2e} ${3 * 1024 ** 2}`,
      ].join("\n");

      expect(
        await settled(
          acquire(3 * GB, {
            ...options,
            treeRss: (pid, stopAt) => sumTreeRss(ps, pid, stopAt),
          }),
        ),
      ).toBe(false);
    } finally {
      daemon.kill();
    }
  });

  it("starts a queued sandbox at once when the run that holds memory and waits for it grants it", async () => {
    const options = machine(0);
    await acquire(4.5 * GB, {
      ...options,
      pid: process.ppid,
      freeMemory: plenty,
    });
    const messages: string[] = [];
    const sandbox = acquire(3.7 * GB, {
      ...options,
      onStart: (message) => messages.push(message),
    });
    expect(await settled(sandbox)).toBe(false);

    expect(
      grantMemory(process.pid, {
        ...options,
        env: { [HELD_ENV]: String(process.ppid) },
      }),
    ).toBe(true);

    const started = await Promise.race([
      sandbox.then(() => true),
      delay(1_000).then(() => false),
    ]);
    expect(started).toBe(true);
    expect(messages).toEqual([
      `starting: run ${process.ppid} holds memory and waits for this one`,
    ]);
    const entry = JSON.parse(
      readFileSync(path.join(options.dir, `${process.pid}.run`), "utf8"),
    );
    expect(entry.settled).toBeUndefined();
    expect(existsSync(path.join(options.dir, `${process.pid}.wait`))).toBe(
      false,
    );
  });

  it("grants nothing from a process that holds no memory, or to a run that does not wait", async () => {
    const options = machine(0);
    void acquire(3.7 * GB, options);
    await delay(20);

    expect(grantMemory(process.pid, { ...options, env: {} })).toBe(false);
    expect(
      grantMemory(process.pid, { ...options, env: { [HELD_ENV]: "1" } }),
    ).toBe(false);
    writeEntry(options.dir, ".run", { pid: process.ppid, estimate: 1 * GB });
    expect(
      grantMemory(deadPid(), {
        ...options,
        env: { [HELD_ENV]: String(process.ppid) },
      }),
    ).toBe(false);
  });

  it("makes a sandbox rebuild wait for memory, then counts its claim again", async () => {
    let free = 64 * GB;
    const options = { ...machine(0), freeMemory: () => free };
    const sandbox = await acquire(0.5 * GB, options);
    sandbox.settle();
    writeEntry(options.dir, ".run", { pid: process.ppid, estimate: 2 * GB });
    free = 5 * GB;

    const rebuild = sandbox.requeue();
    expect(await settled(rebuild)).toBe(false);
    expect(waitsForMemory(process.pid, options)).toBe(true);

    rmSync(path.join(options.dir, `${process.ppid}.run`));
    expect(await settled(rebuild)).toBe(true);
    const entry = JSON.parse(
      readFileSync(path.join(options.dir, `${process.pid}.run`), "utf8"),
    );
    expect(entry.settled).toBeUndefined();
  });

  it("starts a queued sandbox rebuild at once when the e2e run that asked for it grants it memory", async () => {
    let free = 64 * GB;
    const options = { ...machine(0), freeMemory: () => free };
    const sandbox = await acquire(3.7 * GB, options);
    sandbox.settle();
    writeEntry(options.dir, ".run", { pid: process.ppid, estimate: 4.5 * GB });
    free = 5 * GB;

    const rebuild = sandbox.requeue();
    expect(await settled(rebuild)).toBe(false);

    expect(
      grantMemory(process.pid, {
        ...options,
        env: { [HELD_ENV]: String(process.ppid) },
      }),
    ).toBe(true);
    const started = await Promise.race([
      rebuild.then(() => true),
      delay(1_000).then(() => false),
    ]);
    expect(started).toBe(true);
    const entry = JSON.parse(
      readFileSync(path.join(options.dir, `${process.pid}.run`), "utf8"),
    );
    expect(entry.settled).toBeUndefined();
  });

  it("lets a sandbox that an e2e run booted rebuild at once while that run lives", async () => {
    const options = machine(0);
    await acquire(4.5 * GB, {
      ...options,
      pid: process.ppid,
      freeMemory: plenty,
    });
    const sandbox = await acquireMemory(3.7 * GB, {
      ...options,
      env: { [HELD_ENV]: String(process.ppid) },
      outlivesHolder: true,
    });
    sandbox.settle();

    expect(await settled(sandbox.requeue())).toBe(true);
  });
});

describe("acquireMemory's entry files", () => {
  it("replaces an entry file whole when it settles, so a reader never sees half of it", async () => {
    const options = machine(10 * GB);
    const claim = await acquire(1 * GB, options);
    const file = path.join(options.dir, `${process.pid}.run`);
    const before = statSync(file).ino;

    claim.settle();

    expect(statSync(file).ino).not.toBe(before);
    expect(JSON.parse(readFileSync(file, "utf8")).settled).toBe(true);
  });

  it("keeps an unreadable entry file that is new, and removes one that is old", async () => {
    const options = machine(10 * GB);
    const fresh = path.join(options.dir, `${process.ppid}.wait`);
    const old = path.join(options.dir, "1.run");
    writeFileSync(fresh, "{");
    writeFileSync(old, "{");
    const past = new Date(Date.now() - 60_000);
    utimesSync(old, past, past);

    await acquire(1 * GB, options);

    expect(existsSync(fresh)).toBe(true);
    expect(existsSync(old)).toBe(false);
  });
});

describe("the override", () => {
  it("starts a run at once with EGGFLAME_MEMORY_LIMIT=off and keeps its entry visible", async () => {
    const options = machine(0);
    const messages: string[] = [];

    expect(
      await settled(
        acquireMemory(2 * GB, {
          ...options,
          env: { EGGFLAME_MEMORY_LIMIT: "off" },
          onStart: (message) => messages.push(message),
        }),
      ),
    ).toBe(true);
    expect(messages).toEqual(["starting: EGGFLAME_MEMORY_LIMIT=off"]);
    expect(existsSync(path.join(options.dir, `${process.pid}.run`))).toBe(true);
  });
});

describe("settleWhenReady", () => {
  it("settles the claim once the server answers", async () => {
    let ready = false;
    let settledClaim = false;
    const claim = {
      release: () => {},
      unsettle: () => {},
      requeue: async () => {},
      settle: () => {
        settledClaim = true;
      },
    };

    const done = settleWhenReady(claim, async () => ready, 5);
    await delay(20);
    expect(settledClaim).toBe(false);

    ready = true;
    await done;
    expect(settledClaim).toBe(true);
  });
});

describe("the limit's folder", () => {
  it("is one fixed path for the whole machine, whatever TMPDIR says", () => {
    expect(LIMIT_DIR).toBe("/tmp/eggflame-memory-limit");
  });
});

describe("clearStaleLock", () => {
  it("does not delete a lock taken after it judged the old one stale", () => {
    const lock = path.join(newDir(), "admit.lock");
    writeFileSync(lock, "stale");
    const seen = statSync(lock);
    rmSync(lock);
    writeFileSync(lock, "fresh");

    clearStaleLock(lock, seen);

    expect(readFileSync(lock, "utf8")).toBe("fresh");
  });

  it("deletes the lock it judged stale", () => {
    const lock = path.join(newDir(), "admit.lock");
    writeFileSync(lock, "stale");

    clearStaleLock(lock, statSync(lock));

    expect(existsSync(lock)).toBe(false);
  });
});

describe("freeMemory", () => {
  it("reads the kernel's available percentage of physical memory on macOS", () => {
    const read = (name: string) =>
      ({ "kern.memorystatus_level": "65\n", "hw.memsize": `${16 * GB}\n` })[
        name
      ] ?? "";

    expect(freeMemory({ os: "darwin", read, fallback: () => 123 })).toBe(
      0.65 * 16 * GB,
    );
  });

  it("falls back to the OS count when sysctl gives nothing it can read", () => {
    for (const read of [
      () => "garbage",
      (name: string) => (name === "hw.memsize" ? `${16 * GB}` : "250"),
      () => {
        throw new Error("sysctl missing");
      },
    ]) {
      expect(freeMemory({ os: "darwin", read, fallback: () => 123 })).toBe(123);
    }
  });

  it("reads MemAvailable on Linux", () => {
    expect(
      freeMemory({
        os: "linux",
        meminfo: () => "MemTotal: 999 kB\nMemAvailable:    2048 kB\n",
        fallback: () => 123,
      }),
    ).toBe(2048 * 1024);
  });
});

describe("memoryPressure", () => {
  it("reads the kernel's pressure level on macOS and nothing elsewhere", () => {
    const levels = ["1", "2", "4", "7"].map((level) =>
      memoryPressure({ os: "darwin", read: () => `${level}\n` }),
    );

    expect(levels).toEqual(["normal", "warn", "critical", undefined]);
    expect(
      memoryPressure({ os: "freebsd", read: () => "1", psi: () => "" }),
    ).toBeUndefined();
    expect(
      memoryPressure({
        os: "darwin",
        read: () => {
          throw new Error("sysctl missing");
        },
      }),
    ).toBeUndefined();
  });
});

describe("memoryPressure on Linux", () => {
  const psi = (some: string) => () =>
    `some avg10=${some} avg60=0.00 avg300=0.00 total=0\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=0\n`;

  it("reads the stall share of /proc/pressure/memory: normal below 5 %, warn above", () => {
    expect(memoryPressure({ os: "linux", psi: psi("0.42") })).toBe("normal");
    expect(memoryPressure({ os: "linux", psi: psi("12.50") })).toBe("warn");
  });

  it("reads nothing when the kernel has no pressure file", () => {
    expect(
      memoryPressure({
        os: "linux",
        psi: () => {
          throw new Error("ENOENT");
        },
      }),
    ).toBeUndefined();
    expect(memoryPressure({ os: "linux", psi: () => "" })).toBeUndefined();
  });
});

describe("the reserve", () => {
  it("keeps 3 GB for macOS and the apps around it", () => {
    expect(RESERVE).toBe(3 * GB);
  });
});

describe("lowPriority", () => {
  it("runs a command under nice outside CI and as it is in CI", () => {
    expect(lowPriority("pnpm", ["test"], {})).toEqual([
      "/usr/bin/nice",
      ["-n", "10", "pnpm", "test"],
    ]);
    expect(lowPriority("pnpm", ["test"], { CI: "true" })).toEqual([
      "pnpm",
      ["test"],
    ]);
  });
});

describe("processStart", () => {
  it("reads a live process's start time and nothing for a dead one", () => {
    expect(processStart(process.pid)).toMatch(/\d{2}:\d{2}:\d{2} \d{4}$/);
    expect(processStart(deadPid())).toBeUndefined();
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

  it("stops at a descendant that holds its own entry, such as a sandbox daemon an e2e run boots", () => {
    const ps = [
      " 10     1  100",
      " 11    10  200",
      " 13    11   50",
      " 14    10   25",
    ].join("\n");

    expect(sumTreeRss(ps, 10, new Set([10, 11]))).toBe((100 + 25) * 1024);
    expect(sumTreeRss(ps, 11, new Set([10, 11]))).toBe((200 + 50) * 1024);
  });
});
