import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const lockDir = () =>
  process.env.MUTATION_LOCK_DIR ?? join(tmpdir(), "eggflame-mutation.lock");

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const holder = (dir: string) => {
  try {
    return JSON.parse(readFileSync(join(dir, "owner.json"), "utf8")) as {
      pid: number;
      cwd: string;
    };
  } catch {
    return undefined;
  }
};

const ageOf = (dir: string) => {
  try {
    return Date.now() - statSync(dir).mtimeMs;
  } catch {
    return 0;
  }
};

const sleep = (ms: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export const acquireLock = (
  log: (message: string) => void = console.error,
  pollMs = 2000,
): (() => void) => {
  const dir = lockDir();
  let told = "";
  for (;;) {
    try {
      mkdirSync(dir);
      writeFileSync(
        join(dir, "owner.json"),
        JSON.stringify({ pid: process.pid, cwd: process.cwd() }),
      );
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const owner = holder(dir);
      const orphan = !owner && ageOf(dir) > 10_000;
      if (orphan || (owner && !alive(owner.pid))) {
        const stale = `${dir}.stale-${process.pid}`;
        try {
          renameSync(dir, stale);
          rmSync(stale, { recursive: true, force: true });
        } catch {}
        continue;
      }
      const where = owner ? `${owner.cwd} (pid ${owner.pid})` : "another run";
      if (told !== where) {
        log(`Waiting for the mutation run in ${where} to finish.`);
        told = where;
      }
      sleep(pollMs);
    }
  }
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    rmSync(dir, { recursive: true, force: true });
  };
  process.on("exit", release);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      release();
      process.exit(1);
    });
  }
  return release;
};
