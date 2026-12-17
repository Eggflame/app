import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  type Stats,
  statSync,
  writeFileSync,
} from "node:fs";
import { freemem, platform, totalmem } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const GB = 1024 ** 3;

export const ESTIMATES = {
  verify: 3.6 * GB,
  integration: 1.1 * GB,
  e2e: 5.4 * GB,
  "e2e-ui": 5.4 * GB,
  sandbox: 3.6 * GB,
  "shots-states": 7.8 * GB,
} as const;

export type HeavyRun = keyof typeof ESTIMATES;

export const RESERVE = 3 * GB;
export const HELD_ENV = "EGGFLAME_MEMORY_LIMIT_HELD";
export const LIMIT_DIR = "/tmp/eggflame-memory-limit";
const LOCK_STALE_MS = 10_000;
const BACKFILL_MS = 60_000;
const REPORT_MS = 30_000;
const NICE = "/usr/bin/nice";

type Entry = {
  pid: number;
  estimate: number;
  since: number;
  started?: string;
  settled?: boolean;
};

type Env = Record<string, string | undefined>;

export type LimitOptions = {
  dir?: string;
  pid?: number;
  pollMs?: number;
  reserve?: number;
  env?: Env;
  freeMemory?: () => number;
  pressure?: () => Pressure;
  totalMemory?: () => number;
  treeRss?: (pid: number) => number;
  startTime?: (pid: number) => string | undefined;
  onWait?: (message: string) => void;
  onStart?: (message: string) => void;
  now?: () => number;
  backfillMs?: number;
  reportMs?: number;
  outlivesHolder?: boolean;
};

export type Pressure = "normal" | "warn" | "critical" | undefined;

export type Claim = {
  release: () => void;
  settle: () => void;
  unsettle: () => void;
};

const sysctl = (name: string) =>
  execFileSync("/usr/sbin/sysctl", ["-n", name], { encoding: "utf8" }).trim();

export const parseMemAvailable = (meminfo: string) =>
  Number(/MemAvailable:\s+(\d+) kB/.exec(meminfo)?.[1]) * 1024;

const reading = (read: () => number) => {
  try {
    const bytes = read();
    return Number.isFinite(bytes) && bytes > 0 ? bytes : undefined;
  } catch {
    return undefined;
  }
};

/**
 * On macOS this is the kernel's own count of memory it can hand out, the
 * "free percentage" of `memory_pressure`: it includes what compression can
 * reclaim, which free and inactive pages miss.
 */
export const freeMemory = ({
  os = platform(),
  read = sysctl,
  meminfo = () => readFileSync("/proc/meminfo", "utf8"),
  fallback = freemem,
}: {
  os?: NodeJS.Platform;
  read?: (name: string) => string;
  meminfo?: () => string;
  fallback?: () => number;
} = {}) =>
  (os === "darwin"
    ? reading(() => {
        const level = Number(read("kern.memorystatus_level"));
        if (!(level >= 0 && level <= 100)) return Number.NaN;
        return (level / 100) * Number(read("hw.memsize"));
      })
    : reading(() => parseMemAvailable(meminfo()))) ?? fallback();

const PRESSURE_LEVELS: Record<string, Pressure> = {
  "1": "normal",
  "2": "warn",
  "4": "critical",
};

export const memoryPressure = ({
  os = platform(),
  read = sysctl,
}: {
  os?: NodeJS.Platform;
  read?: (name: string) => string;
} = {}): Pressure => {
  if (os !== "darwin") return undefined;
  try {
    return PRESSURE_LEVELS[read("kern.memorystatus_vm_pressure_level").trim()];
  } catch {
    return undefined;
  }
};

export const sumTreeRss = (psOutput: string, root: number) => {
  const children = new Map<number, number[]>();
  const rss = new Map<number, number>();
  for (const line of psOutput.split("\n")) {
    const [pid, ppid, kb] = line.trim().split(/\s+/).map(Number);
    if (!pid || Number.isNaN(kb)) continue;
    rss.set(pid, kb * 1024);
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  let total = 0;
  const queue = [root];
  for (let pid = queue.pop(); pid !== undefined; pid = queue.pop()) {
    total += rss.get(pid) ?? 0;
    queue.push(...(children.get(pid) ?? []));
  }
  return total;
};

export const treeRss = (pid: number) => {
  try {
    const output = execFileSync("/bin/ps", ["-A", "-o", "pid=,ppid=,rss="], {
      encoding: "utf8",
    });
    return sumTreeRss(output, pid);
  } catch {
    return 0;
  }
};

export const processStart = (pid: number) => {
  try {
    const started = execFileSync(
      "/bin/ps",
      ["-o", "lstart=", "-p", String(pid)],
      { encoding: "utf8", env: { ...process.env, LC_ALL: "C" } },
    ).trim();
    return started || undefined;
  } catch {
    return undefined;
  }
};

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const lives = (entry: Entry, startTime: (pid: number) => string | undefined) =>
  isAlive(entry.pid) &&
  (entry.started === undefined ||
    (startTime(entry.pid) ?? entry.started) === entry.started);

const runFile = (dir: string, pid: number) => path.join(dir, `${pid}.run`);
const waitFile = (dir: string, pid: number) => path.join(dir, `${pid}.wait`);

const readEntries = (
  dir: string,
  suffix: ".run" | ".wait",
  startTime: (pid: number) => string | undefined,
) =>
  readdirSync(dir)
    .filter((name) => name.endsWith(suffix))
    .flatMap((name): Entry[] => {
      const file = path.join(dir, name);
      try {
        const entry = JSON.parse(readFileSync(file, "utf8")) as Entry;
        if (lives(entry, startTime)) return [entry];
      } catch {}
      rmSync(file, { force: true });
      return [];
    });

/**
 * Moves the lock aside before it deletes it, and puts it back when the lock
 * it moved is not the one judged stale, so it never deletes a fresh lock.
 */
export const clearStaleLock = (lock: string, seen: Stats) => {
  const grave = `${lock}.stale-${randomUUID()}`;
  try {
    renameSync(lock, grave);
  } catch {
    return;
  }
  const moved = statSync(grave);
  if (moved.ino !== seen.ino || moved.mtimeMs !== seen.mtimeMs) {
    try {
      linkSync(grave, lock);
    } catch {}
  }
  rmSync(grave, { recursive: true, force: true });
};

const withLock = <T>(dir: string, action: () => T) => {
  const lock = path.join(dir, "admit.lock");
  const token = randomUUID();
  try {
    writeFileSync(lock, token, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const held = statSync(lock, { throwIfNoEntry: false });
    if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) {
      clearStaleLock(lock, held);
    }
    return undefined;
  }
  try {
    return action();
  } finally {
    try {
      if (readFileSync(lock, "utf8") === token) rmSync(lock, { force: true });
    } catch {}
  }
};

const gb = (bytes: number) => `${(bytes / GB).toFixed(1)} GB`;

export const waitsForMemory = (
  pid: number,
  { dir = LIMIT_DIR }: LimitOptions = {},
) => existsSync(waitFile(dir, pid)) && isAlive(pid);

export const inCI = (env: Env) => env.CI === "true";

const heldBy = (
  env: Env,
  dir: string,
  startTime: (pid: number) => string | undefined,
) => {
  const pid = Number(env[HELD_ENV]);
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    const entry = JSON.parse(readFileSync(runFile(dir, pid), "utf8")) as Entry;
    return entry.pid === pid && lives(entry, startTime);
  } catch {
    return false;
  }
};

const PASS_THROUGH: Claim = {
  release: () => {},
  settle: () => {},
  unsettle: () => {},
};

/**
 * Waits until free memory, less a reserve for macOS and the apps around it,
 * covers `estimate` and what the runs already admitted have yet to claim.
 * A run with no other holder starts at once while the kernel reports normal
 * pressure. No run needs more than the machine can ever free: its total less
 * twice the reserve. Runs start in the order they asked, but while the first
 * does not fit, a later run that fits may start, until the first has waited
 * `backfillMs` and could fit once the unsettled holders end: a run that cannot
 * fit beside the settled holders, such as a long-lived sandbox, never blocks
 * later runs. A holder settles its claim once its processes use the memory:
 * it stays visible but adds no pending memory. In CI, and inside a run that
 * holds memory already, it admits at once; a nested run that outlives its
 * holder, such as a sandbox daemon an e2e run boots, keeps its own settled
 * entry, because the holder's estimate covers its boot.
 */
export const acquireMemory = async (
  estimate: number,
  {
    dir = LIMIT_DIR,
    pid = process.pid,
    pollMs = 2_000,
    reserve = RESERVE,
    env = process.env,
    freeMemory: free = freeMemory,
    pressure = memoryPressure,
    totalMemory = totalmem,
    treeRss: rssOf = treeRss,
    startTime = processStart,
    onWait,
    onStart,
    now = Date.now,
    backfillMs = BACKFILL_MS,
    reportMs = REPORT_MS,
    outlivesHolder = false,
  }: LimitOptions = {},
): Promise<Claim> => {
  if (inCI(env)) return PASS_THROUGH;
  const nested = heldBy(env, dir, startTime);
  if (nested && !outlivesHolder) return PASS_THROUGH;
  mkdirSync(dir, { recursive: true });
  const entry: Entry = {
    pid,
    estimate,
    since: now(),
    started: startTime(pid),
  };
  const mark = (settled: boolean) => {
    if (existsSync(runFile(dir, pid))) {
      writeFileSync(runFile(dir, pid), JSON.stringify({ ...entry, settled }));
    }
  };
  const claim: Claim = {
    release: () => {
      rmSync(runFile(dir, pid), { force: true });
      if (env[HELD_ENV] === String(pid)) delete env[HELD_ENV];
    },
    settle: () => mark(true),
    unsettle: () => mark(false),
  };
  if (nested) {
    writeFileSync(
      runFile(dir, pid),
      JSON.stringify({ ...entry, settled: true }),
    );
    return claim;
  }
  writeFileSync(waitFile(dir, pid), JSON.stringify(entry));
  const needOf = (bytes: number) =>
    Math.min(bytes, totalMemory() - 2 * reserve);

  const admit = () => {
    const others = readEntries(dir, ".run", startTime).filter(
      (run) => run.pid !== pid,
    );
    const level = pressure();
    const unsettled = others.filter((run) => !run.settled);
    const settledCount = others.length - unsettled.length;
    const unsettledRss = new Map(
      unsettled.map((run) => [run.pid, rssOf(run.pid)]),
    );
    const pending = unsettled.reduce(
      (sum, run) =>
        sum + Math.max(0, run.estimate - (unsettledRss.get(run.pid) ?? 0)),
      0,
    );
    const freeNow = free();
    const available = freeNow - reserve - pending;
    const fits = (bytes: number) =>
      Number.isFinite(freeNow) &&
      ((others.length === 0 && level === "normal") ||
        available >= needOf(bytes));
    const fitsOnceUnsettledEnd = (bytes: number) =>
      Number.isFinite(freeNow) &&
      ((settledCount === 0 && level === "normal") ||
        freeNow +
          [...unsettledRss.values()].reduce((sum, rss) => sum + rss, 0) -
          reserve >=
          needOf(bytes));
    const blocker =
      settledCount > 0
        ? `until ${settledCount} settled run(s) end`
        : "in the memory free now";
    const cannotFit = (bytes: number) =>
      `a run that needs ${gb(needOf(bytes))} has waited over ${backfillMs / 1000} s but cannot start ${blocker}, so later runs go ahead`;
    const self = { ...entry };
    const ahead = readEntries(dir, ".wait", startTime)
      .filter((run) => run.pid !== pid)
      .filter(
        (run) =>
          run.since < self.since || (run.since === self.since && run.pid < pid),
      )
      .sort((a, b) => a.since - b.since || a.pid - b.pid);
    const passed: string[] = [];
    for (const run of ahead) {
      if (fits(run.estimate)) return { wait: "an earlier run is starting" };
      if (now() - run.since < backfillMs) continue;
      if (fitsOnceUnsettledEnd(run.estimate)) {
        return {
          wait: `an earlier run has waited over ${backfillMs / 1000} s and goes first`,
        };
      }
      passed.push(cannotFit(run.estimate));
    }
    const because = passed.length > 0 ? `; ${passed.join("; ")}` : "";
    if (!fits(estimate)) {
      const reason = `needs ${gb(needOf(estimate))}, ${gb(Math.max(0, available) || 0)} free after a ${gb(reserve)} reserve and ${others.length} heavy run(s) already running, pressure ${level ?? "unknown"}`;
      const aged = now() - entry.since >= backfillMs;
      return {
        wait:
          aged && settledCount > 0 && !fitsOnceUnsettledEnd(estimate)
            ? `${reason}; it cannot start until ${settledCount} settled run(s) end, so later runs go ahead`
            : `${reason}${because}`,
      };
    }
    writeFileSync(runFile(dir, pid), JSON.stringify(entry));
    rmSync(waitFile(dir, pid), { force: true });
    return {
      started:
        (others.length === 0 && level === "normal"
          ? "no other heavy run, pressure normal"
          : `${gb(available)} free after a ${gb(reserve)} reserve and ${others.length} heavy run(s) already running`) +
        because,
    };
  };

  let reported: number | undefined;
  let lastReason: string | undefined;
  for (;;) {
    const result = withLock(dir, admit);
    if (result && "started" in result) {
      onStart?.(`starting: ${result.started}`);
      break;
    }
    const reason = result?.wait;
    const kind = reason?.replace(/\d+(\.\d+)? GB/g, "");
    if (reason && kind !== lastReason) {
      onWait?.(`waiting for memory: ${reason}`);
      lastReason = kind;
      reported = now();
    } else if (reported !== undefined && now() - reported >= reportMs) {
      onWait?.(
        `still waiting for memory after ${Math.round((now() - entry.since) / 1000)} s`,
      );
      reported = now();
    }
    await delay(pollMs);
  }
  env[HELD_ENV] = String(pid);
  return claim;
};

export const settleWhenReady = async (
  claim: Claim,
  isReady: () => Promise<boolean>,
  pollMs = 2_000,
) => {
  while (!(await isReady().catch(() => false))) await delay(pollMs);
  claim.settle();
};

export const lowPriority = (
  command: string,
  args: string[],
  env: Env = process.env,
): [string, string[]] =>
  !inCI(env) && existsSync(NICE)
    ? [NICE, ["-n", "10", command, ...args]]
    : [command, args];
