/**
 * Playwright's `webServer.command`: one stack per worker on the sandbox.
 *
 * Locally it boots or reuses this worktree's sandbox (`tests/sandbox`), which
 * owns the shared MongoDB, the production build and the proxy on `APP_PORT`,
 * and rebuilds when the code changed. In CI, or with `E2E_APP_IMAGE`, it starts
 * the MongoDB, the build and the proxy itself, as nothing else runs there.
 *
 * Then, on every run: a fresh template database with the schema and the
 * admin, cloned into one database per worker, and per worker a fake Stripe,
 * a redirect service and an app server, `next start` on the sandbox build or a
 * container of `E2E_APP_IMAGE`. Everything it starts, it stops at exit.
 */

import type { ChildProcess } from "node:child_process";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { MongoClient } from "mongodb";
import { type FakeServices, startFakeServices } from "../fakes";
import { e2eRunPid, start } from "../sandbox/lifecycle";
import {
  BUILD_DIST_DIR,
  E2E_PID_FILE,
  ROOT_DIR,
  SANDBOX_DIR,
} from "../sandbox/paths";
import { runTsx, waitUntilAnswers } from "../sandbox/process";
import { acquireLease, ensureSharedMongo } from "../sandbox/shared-mongo";
import {
  containerName,
  installRedirect,
  prepareDatabase,
  startApp,
  startRedirect,
} from "../sandbox/stack";
import { ensureBuild } from "./build-cache";
import { cloneDatabase } from "./database";
import { startProxy } from "./proxy";
import {
  APP_PORT,
  BASE_URL,
  databaseUrlFor,
  MONGO_PORT,
  sandboxEnv,
  stackEnv,
  stackFor,
  TEMPLATE_DB_NAME,
  WORKERS,
} from "./sandbox";

const APP_IMAGE = process.env.E2E_APP_IMAGE;
const STANDALONE = Boolean(process.env.CI || APP_IMAGE);

const env = { ...process.env, ...sandboxEnv };
const stacks = Array.from({ length: WORKERS }, (_, index) => stackFor(index));
const TEMPLATE_URL = databaseUrlFor(TEMPLATE_DB_NAME);

const children: ChildProcess[] = [];
const fakes: FakeServices[] = [];
let proxy: Server | undefined;
let releaseLease: (() => void) | undefined;
let shuttingDown = false;

const log = (message: string) => console.log(`[e2e] ${message}`);

const dropDatabases = async () => {
  const client = new MongoClient(TEMPLATE_URL, {
    serverSelectionTimeoutMS: 2_000,
  });
  try {
    await Promise.all(
      [TEMPLATE_DB_NAME, ...stacks.map((stack) => stack.dbName)].map((name) =>
        client.db(name).dropDatabase(),
      ),
    );
  } catch {
  } finally {
    await client.close();
  }
};

const shutdown = async (code: number) => {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) child.kill("SIGTERM");
  if (APP_IMAGE) {
    spawnSync(
      "docker",
      ["rm", "-f", ...stacks.map((stack) => containerName(stack.appPort))],
      { stdio: "ignore" },
    );
  }
  proxy?.close();
  await Promise.all(fakes.map((fake) => fake.stop()));
  await dropDatabases();
  releaseLease?.();
  rmSync(E2E_PID_FILE, { force: true });
  process.exit(code);
};

const keep = (child: ChildProcess) => {
  children.push(child);
  child.on("exit", (code) => shutdown(code ?? 1));
  child.on("error", (error) => {
    console.error("[e2e] a child process failed", error);
    void shutdown(1);
  });
  return child;
};

const startBase = async () => {
  if (!STANDALONE) {
    log("booting or reusing the sandbox");
    await start("build", false, true);
    return;
  }
  releaseLease = acquireLease();
  await ensureSharedMongo(MONGO_PORT);
  proxy = await startProxy(APP_PORT, {
    workers: stacks.map((stack) => stack.appUrl),
  });
  if (APP_IMAGE) return;
  await ensureBuild({
    root: ROOT_DIR,
    distDir: BUILD_DIST_DIR,
    origin: BASE_URL,
  });
};

const prepareDatabases = async () => {
  const templateEnv = { ...env, DATABASE_URL: TEMPLATE_URL };
  await prepareDatabase(templateEnv);
  await runTsx("tests/setup/seed-admin.ts", [], { env: templateEnv });
  const client = await MongoClient.connect(TEMPLATE_URL);
  try {
    const template = client.db(TEMPLATE_DB_NAME);
    await Promise.all(
      stacks.map((stack) => cloneDatabase(template, client.db(stack.dbName))),
    );
  } finally {
    await client.close();
  }
  log(`cloned a fresh database for each of ${WORKERS} workers`);
};

const startStack = async (stack: (typeof stacks)[number]) => {
  fakes.push(await startFakeServices(stack.fakePort));
  const redirect = await startRedirect(env, {
    databaseUrl: stack.databaseUrl,
    dbName: stack.dbName,
    port: stack.shortLinkPort,
  });
  keep(redirect.child);
  keep(startApp(stackEnv(stack), { image: APP_IMAGE }));
  await Promise.all([
    redirect.ready,
    waitUntilAnswers(`${stack.appUrl}/login`, 120_000),
  ]);
};

const main = async () => {
  const running = await e2eRunPid();
  if (running) {
    throw new Error(`another e2e run (pid ${running}) uses this worktree`);
  }
  mkdirSync(SANDBOX_DIR, { recursive: true });
  writeFileSync(E2E_PID_FILE, String(process.pid));

  await startBase();
  log("preparing the databases and the redirect service");
  await Promise.all([prepareDatabases(), installRedirect(env)]);
  await Promise.all(stacks.map(startStack));
  log(`serving ${WORKERS} workers on ${BASE_URL}`);
};

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown(0);
  });
}

main().catch(async (error) => {
  console.error("[e2e] failed to start", error);
  await shutdown(1);
});
