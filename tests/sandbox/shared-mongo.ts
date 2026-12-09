import { spawn } from "node:child_process";
import {
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { ROOT_DIR } from "./paths";

export const SHARED_MONGO_DIR =
  process.env.SANDBOX_MONGO_DIR ??
  path.join(homedir(), ".cache/eggflame-sandbox-mongo");

const LOCK_STALE_MS = 60_000;
const START_TIMEOUT_MS = 120_000;

type Options = { dir?: string };

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const leaseDir = (dir: string) => path.join(dir, "leases");
const stateFile = (dir: string) => path.join(dir, "mongo.json");

export const acquireLease = (
  pid: number = process.pid,
  { dir = SHARED_MONGO_DIR }: Options = {},
) => {
  mkdirSync(leaseDir(dir), { recursive: true });
  const file = path.join(leaseDir(dir), String(pid));
  writeFileSync(file, "");
  return () => rmSync(file, { force: true });
};

export const liveLeases = ({ dir = SHARED_MONGO_DIR }: Options = {}) => {
  let names: string[] = [];
  try {
    names = readdirSync(leaseDir(dir));
  } catch {
    return 0;
  }
  let live = 0;
  for (const name of names) {
    if (isAlive(Number.parseInt(name, 10))) live += 1;
    else rmSync(path.join(leaseDir(dir), name), { force: true });
  }
  return live;
};

export const idleExpired = (
  lastUsedAt: number,
  now: number,
  idleMs: number,
  leases: number,
) => leases === 0 && now - lastUsedAt >= idleMs;

export const readSharedMongo = ({ dir = SHARED_MONGO_DIR }: Options = {}) => {
  try {
    const state = JSON.parse(readFileSync(stateFile(dir), "utf8")) as {
      pid: number;
      port: number;
    };
    return isAlive(state.pid) ? state : undefined;
  } catch {
    return undefined;
  }
};

export const writeSharedMongo = (
  state: { pid: number; port: number },
  { dir = SHARED_MONGO_DIR }: Options = {},
) => writeFileSync(stateFile(dir), JSON.stringify(state));

export const clearSharedMongo = ({ dir = SHARED_MONGO_DIR }: Options = {}) =>
  rmSync(stateFile(dir), { force: true });

const tryLock = (lock: string) => {
  try {
    mkdirSync(lock);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const held = statSync(lock, { throwIfNoEntry: false });
    if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) {
      rmSync(lock, { recursive: true, force: true });
    }
    return false;
  }
};

export const ensureSharedMongo = async (
  port: number,
  {
    dir = SHARED_MONGO_DIR,
    env = process.env,
  }: Options & {
    env?: NodeJS.ProcessEnv;
  } = {},
) => {
  mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, "start.lock");
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (readSharedMongo({ dir })) return;
    if (tryLock(lock)) {
      try {
        if (readSharedMongo({ dir })) return;
        const log = openSync(path.join(dir, "mongo.log"), "w");
        const daemon = spawn(
          process.execPath,
          [
            "--import",
            "tsx",
            path.join(ROOT_DIR, "tests/sandbox/mongo-daemon.ts"),
          ],
          {
            cwd: ROOT_DIR,
            detached: true,
            env: {
              ...env,
              SANDBOX_MONGO_DIR: dir,
              SANDBOX_MONGO_PORT: String(port),
            },
            stdio: ["ignore", log, log],
          },
        );
        daemon.unref();
        while (Date.now() < deadline) {
          if (readSharedMongo({ dir })) return;
          if (daemon.exitCode !== null) {
            throw new Error(
              `the shared MongoDB exited, see ${path.join(dir, "mongo.log")}`,
            );
          }
          await delay(200);
        }
      } finally {
        rmSync(lock, { recursive: true, force: true });
      }
    }
    await delay(200);
  }
  throw new Error("the shared MongoDB did not start in time");
};
