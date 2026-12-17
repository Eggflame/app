import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import type { Server } from "node:http";
import path from "node:path";
import { type FakeServices, startFakeServices } from "../fakes";
import { ensureBuild } from "../setup/build-cache";
import { acquireMemory, type Claim, ESTIMATES } from "../setup/memory-limit";
import { startProxy } from "../setup/proxy";
import { APP_PORT, MAX_WORKERS, stackFor } from "../setup/sandbox";
import { lastActivityAt } from "./activity";
import { dropDatabase, dropE2eDatabases } from "./empty-database";
import {
  appEnvWith,
  keysEnv,
  SANDBOX_APP_URL,
  SANDBOX_BASE_URL,
  SANDBOX_DATABASE_URL,
  SANDBOX_DB_NAME,
  SANDBOX_FAKE_PORT,
  SANDBOX_MONGO_PORT,
  SANDBOX_SHORT_LINK_PORT,
} from "./env";
import { sourceFingerprint } from "./fingerprint";
import { e2eRunPid, type Mode, writeState } from "./lifecycle";
import { BUILD_DIST_DIR, E2E_PID_FILE, ROOT_DIR } from "./paths";
import { seedScenario, waitUntilAnswers } from "./process";
import { acquireLease, ensureSharedMongo } from "./shared-mongo";
import {
  installRedirect,
  NEXT_BIN,
  prepareDatabase,
  startRedirect as startRedirectService,
} from "./stack";

const MODE: Mode = process.env.SANDBOX_MODE === "dev" ? "dev" : "build";
const KEYS = process.env.SANDBOX_KEYS === "1";
const appEnv = appEnvWith(KEYS ? keysEnv() : {});

const env = {
  ...process.env,
  ...appEnv,
  NEXT_TELEMETRY_DISABLED: "1",
  ...(MODE === "build" ? { NEXT_DIST_DIR: BUILD_DIST_DIR } : {}),
};

// In build mode the proxy owns the public port, so e2e workers share the
// sandbox's build and origin. `next dev` keeps the port for its hot reload.
const APP_LISTEN_PORT = MODE === "dev" ? APP_PORT : Number(appEnv.PORT);

let proxy: Server | undefined;
let fakes: FakeServices | undefined;
let redirect: ChildProcess | undefined;
let app: ChildProcess | undefined;
let shuttingDown = false;
let restartingApp = false;
let lastOutputAt = Date.now();
let generation = 0;
let fingerprint: string | undefined;

const IDLE_MS = Number(process.env.SANDBOX_IDLE_MINUTES ?? 5) * 60_000;

const log = (message: string) => console.log(`[sandbox] ${message}`);

const terminate = (child: ChildProcess | undefined) =>
  new Promise<void>((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      return resolve();
    }
    const timer = setTimeout(resolve, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });

const shutdown = async (code: number) => {
  if (shuttingDown) return;
  shuttingDown = true;
  log("stopping");

  await Promise.all([terminate(app), terminate(redirect)]);
  proxy?.close();
  await fakes?.stop();
  const [, e2e] = await Promise.all([
    dropDatabase(SANDBOX_DATABASE_URL),
    dropE2eDatabases(SANDBOX_DATABASE_URL, stackFor(0).dbName, E2E_PID_FILE),
  ]);
  if (e2e === "kept") log("kept the e2e databases: an e2e run uses them");

  process.exit(code);
};

const startDatabase = async () => {
  log(`using the shared MongoDB on port ${SANDBOX_MONGO_PORT}`);
  const release = acquireLease();
  process.on("exit", release);
  await ensureSharedMongo(SANDBOX_MONGO_PORT);

  log(`pushing the Prisma schema to database ${SANDBOX_DB_NAME}`);
  await prepareDatabase(env);
  log("database ready");
};

const startRedirect = async () => {
  log("installing the redirect service");
  await installRedirect(env);

  log(`starting the redirect service on port ${SANDBOX_SHORT_LINK_PORT}`);
  const service = await startRedirectService(env, {
    databaseUrl: SANDBOX_DATABASE_URL,
    dbName: SANDBOX_DB_NAME,
    port: SANDBOX_SHORT_LINK_PORT,
  });
  redirect = service.child;
  redirect.on("exit", (code) => shutdown(code ?? 1));
  await service.ready;
  log("redirect service ready");
};

const build = async () => {
  for (;;) {
    const current = sourceFingerprint(ROOT_DIR);
    const built = existsSync(path.join(ROOT_DIR, BUILD_DIST_DIR, "BUILD_ID"));
    if (built && current === fingerprint) return;
    await writeState({
      mode: MODE,
      keys: KEYS,
      fingerprint: current,
      generation,
      ready: false,
    });
    await ensureBuild({
      root: ROOT_DIR,
      distDir: BUILD_DIST_DIR,
      origin: SANDBOX_BASE_URL,
      source: current,
      log,
    });
    fingerprint = current;
  }
};

const startApp = async () => {
  if (MODE === "build") await build();
  const command = MODE === "dev" ? ["dev"] : ["start"];
  log(`starting next ${command[0]} on port ${APP_LISTEN_PORT}`);
  app = spawn(NEXT_BIN, [...command, "-p", String(APP_LISTEN_PORT)], {
    cwd: ROOT_DIR,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [app.stdout, app.stderr]) {
    stream?.on("data", (chunk: Buffer) => {
      lastOutputAt = Date.now();
      process.stdout.write(chunk);
    });
  }
  app.on("exit", (code) => {
    if (!restartingApp) void shutdown(code ?? 1);
  });
  await waitUntilAnswers(`${SANDBOX_BASE_URL}/login`, 180_000);
  log("app ready");
};

const markReady = () => {
  generation += 1;
  return writeState({
    mode: MODE,
    keys: KEYS,
    fingerprint,
    generation,
    ready: true,
  });
};

const stopApp = () =>
  new Promise<void>((resolve) => {
    if (!app || app.exitCode !== null || app.signalCode !== null) {
      return resolve();
    }
    app.once("exit", () => resolve());
    app.kill("SIGTERM");
  });

let claim: Claim | undefined;
let rebuilding: Promise<void> | undefined;
let rebuildRequested = false;

const rebuild = async () => {
  await writeState({
    mode: MODE,
    keys: KEYS,
    fingerprint,
    generation,
    ready: false,
  });
  try {
    restartingApp = true;
    await stopApp();
    restartingApp = false;
    await claim?.requeue();
    await startApp();
  } finally {
    claim?.settle();
  }
  await markReady();
};

const main = async () => {
  await writeState({
    mode: MODE,
    keys: KEYS,
    generation,
    ready: false,
  });
  claim = await acquireMemory(ESTIMATES.sandbox, {
    onWait: log,
    onStart: log,
    outlivesHolder: true,
  });
  process.on("exit", claim.release);

  const startedAt = Date.now();

  log(
    appEnv.STRIPE_API_BASE_URL
      ? `Stripe: fake at ${appEnv.STRIPE_API_BASE_URL}`
      : "Stripe: test mode, keys from .env.local",
  );
  log(`starting fake external services on port ${SANDBOX_FAKE_PORT}`);
  fakes = await startFakeServices(SANDBOX_FAKE_PORT);
  if (MODE === "build") {
    proxy = await startProxy(APP_PORT, {
      workers: Array.from(
        { length: MAX_WORKERS },
        (_, index) => stackFor(index).appUrl,
      ),
      fallback: SANDBOX_APP_URL,
    });
    log(`serving ${SANDBOX_BASE_URL}, e2e workers by their header`);
  }

  await Promise.all([
    startApp(),
    startDatabase().then(() => {
      log('seeding scenario "default"');
      return Promise.all([startRedirect(), seedScenario("default")]);
    }),
  ]);

  claim.settle();
  await markReady();
  log(`ready in ${Math.round((Date.now() - startedAt) / 1000)} s`);

  const stopWhenIdle = async () => {
    if (rebuilding !== undefined || (await e2eRunPid())) return;
    const lastUse = Math.max(lastOutputAt, await lastActivityAt());
    if (Date.now() - lastUse < IDLE_MS) return;
    log("idle, stopping");
    void shutdown(0);
  };
  setInterval(() => {
    void stopWhenIdle();
  }, 30_000).unref();
};

const rebuildWhileRequested = async () => {
  while (rebuildRequested && !shuttingDown) {
    rebuildRequested = false;
    await rebuild();
  }
};

process.on("SIGUSR2", () => {
  if (MODE !== "build" || generation === 0 || shuttingDown) return;
  log("rebuild requested");
  rebuildRequested = true;
  if (rebuilding !== undefined) return;
  rebuilding = rebuildWhileRequested()
    .catch(async (error) => {
      console.error("[sandbox] rebuild failed", error);
      await shutdown(1);
    })
    .finally(() => {
      rebuilding = undefined;
    });
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown(0);
  });
}

main().catch(async (error) => {
  console.error("[sandbox] failed to start", error);
  await shutdown(1);
});
