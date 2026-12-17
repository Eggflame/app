/**
 * Playwright's `webServer.command`: one stack per worker on the sandbox.
 *
 * Locally it boots or reuses this worktree's sandbox (`tests/sandbox`), which
 * owns the shared MongoDB, the production build and the proxy on `APP_PORT`,
 * and rebuilds when the code changed. In CI, or with `E2E_APP_IMAGE`, it starts
 * the MongoDB, the build and the proxy itself, as nothing else runs there.
 *
 * Then, on every run: a template database with the schema and the admin,
 * cloned into a fresh database per worker, and per worker a fake Stripe,
 * a redirect service and an app server, `next start` on the sandbox build or a
 * container of `E2E_APP_IMAGE`. Everything it starts, it stops at exit.
 */

import type { ChildProcess } from "node:child_process";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import path from "node:path";
import { MongoClient } from "mongodb";
import { type FakeServices, startFakeServices } from "../fakes";
import { acquireLock, releaseLock } from "../sandbox/e2e-lock";
import { sourceFingerprint } from "../sandbox/fingerprint";
import { start, stop } from "../sandbox/lifecycle";
import {
  BUILD_DIST_DIR,
  DEMO_FILE,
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
import { inCI } from "./ci";
import { prepareWorkerDatabase } from "./database";
import { acquireMemory, ESTIMATES } from "./memory-limit";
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
const STANDALONE = inCI() || Boolean(APP_IMAGE);

const env = { ...process.env, ...sandboxEnv };
const stacks = Array.from({ length: WORKERS }, (_, index) => stackFor(index));
const TEMPLATE_INPUTS = [
  "tests/helpers/admin.ts",
  "tests/setup/sandbox.ts",
  "tests/setup/seed-admin.ts",
];

const children: ChildProcess[] = [];
const fakes: FakeServices[] = [];
let proxy: Server | undefined;
let releaseLease: (() => void) | undefined;
let shuttingDown = false;

const log = (message: string) => console.log(`[e2e] ${message}`);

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
  releaseLease?.();
  releaseLock(E2E_PID_FILE);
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

const servesBaseUrl = async () => {
  try {
    return JSON.parse(await readFile(DEMO_FILE, "utf8")).baseUrl === BASE_URL;
  } catch {
    return true;
  }
};

const startBase = async () => {
  if (!STANDALONE) {
    if (!(await servesBaseUrl())) {
      log("stopping a sandbox from older code, which has no proxy");
      await stop();
    }
    log("booting or reusing the sandbox");
    await start("build", false, true);
    return;
  }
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

const templateName = () => {
  const hash = createHash("sha1").update(sourceFingerprint(ROOT_DIR));
  for (const file of TEMPLATE_INPUTS) {
    hash.update(readFileSync(path.join(ROOT_DIR, file)));
  }
  return `${TEMPLATE_DB_NAME}_${hash.digest("hex").slice(0, 12)}`;
};

/**
 * The schema and the admin, kept on the shared MongoDB between runs until
 * the code changes, because the schema push and the seed take most of a warm
 * start.
 */
const prepareTemplate = async (client: MongoClient) => {
  const name = templateName();
  const ready = client
    .db(TEMPLATE_DB_NAME)
    .collection<{ _id: string }>("ready");
  if (await ready.findOne({ _id: name })) return client.db(name);

  log("pushing the schema and seeding the admin into a new template");
  await Promise.all([
    ready.deleteMany({}),
    client.db(TEMPLATE_DB_NAME).collection("clones").deleteMany({}),
  ]);
  const { databases } = await client
    .db()
    .admin()
    .listDatabases({ nameOnly: true });
  await Promise.all(
    databases
      .filter((db) => db.name.startsWith(`${TEMPLATE_DB_NAME}_`))
      .map((db) => client.db(db.name).dropDatabase()),
  );
  const templateEnv = { ...env, DATABASE_URL: databaseUrlFor(name) };
  await prepareDatabase(templateEnv);
  await runTsx("tests/setup/seed-admin.ts", [], { env: templateEnv });
  await ready.insertOne({ _id: name });
  return client.db(name);
};

/**
 * A worker database cloned from the current template is refilled in place,
 * which keeps its indexes and is faster than a new clone.
 */
const prepareDatabases = async () => {
  const client = await MongoClient.connect(databaseUrlFor(TEMPLATE_DB_NAME));
  try {
    const template = await prepareTemplate(client);
    const clones = client
      .db(TEMPLATE_DB_NAME)
      .collection<{ _id: string; template: string }>("clones");
    await Promise.all(
      stacks.map(async ({ dbName }) => {
        const clone = await clones.findOneAndDelete({ _id: dbName });
        await prepareWorkerDatabase(template, client.db(dbName), {
          refill: clone?.template === template.databaseName,
        });
        await clones.insertOne({
          _id: dbName,
          template: template.databaseName,
        });
      }),
    );
  } finally {
    await client.close();
  }
  log(`gave each of ${WORKERS} workers a fresh database`);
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
  const claim = await acquireMemory(ESTIMATES.e2e, {
    onWait: log,
    onStart: log,
  });
  process.on("exit", claim.release);
  mkdirSync(SANDBOX_DIR, { recursive: true });
  acquireLock(E2E_PID_FILE);

  releaseLease = acquireLease();
  await ensureSharedMongo(MONGO_PORT);
  await Promise.all([
    startBase(),
    prepareDatabases(),
    STANDALONE && installRedirect(env),
  ]);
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
