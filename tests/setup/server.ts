/**
 * Web-server wrapper used as Playwright's `webServer.command`.
 *
 * Playwright starts (and waits for) `webServer` *before* it runs `globalSetup`,
 * so a global setup cannot provision the database the app needs to boot. This
 * wrapper owns the whole sandbox instead, in strict order:
 *
 *   1. boot one MongoDB replica set, on `E2E_MONGO_DB_PATH` when set (a tmpfs
 *      in CI)
 *   2. into worker 0's database: `prisma db push`, the partial unique indexes
 *      on `payout.lineItemId` and `payout.stripeTransferId` the schema cannot
 *      express, and the admin user the specs log in as
 *   3. clone that database, indexes included, for every other worker
 *   4. per worker: a fake Stripe and a redirect service on that database
 *   5. `next build` once (the app under test is always a production build)
 *   6. per worker: `next start` on that worker's database and fakes
 *   7. the proxy on the public port, which routes by `WORKER_HEADER`
 *
 * With `E2E_APP_IMAGE` set, steps 5 and 6 run one container of that Docker
 * image per worker instead, so CI tests the image it deploys. The command in
 * `E2E_APP_IMAGE_LOADER`, when set, loads that image while steps 1 to 4 run.
 *
 * Everything runs against dummy secrets from `tests/setup/sandbox.ts`; no
 * external service is contacted. Playwright terminates this process when the
 * run finishes, and the signal handlers below stop every child.
 */

import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { cpus } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { type FakeServices, startFakeServices } from "../fakes";
import { type CpuSample, cpuBetween, sampleCpu } from "./cpu";
import { cloneDatabase } from "./database";
import { startProxy } from "./proxy";
import {
  APP_PORT,
  MONGO_PORT,
  MONGO_REPLICA_SET,
  type Stack,
  sandboxEnv,
  stackEnv,
  stackFor,
  WORKERS,
} from "./sandbox";
import { acquireSlot, SLOT_COUNT } from "./slots";

const env = { ...process.env, ...sandboxEnv };

const REDIRECT_SERVICE_DIR = "services/redirect";
const NEXT_BIN = "node_modules/.bin/next";
const APP_IMAGE = process.env.E2E_APP_IMAGE;
const APP_IMAGE_LOADER = process.env.E2E_APP_IMAGE_LOADER;
const containerOf = (stack: Stack) => `e2e-app-${process.pid}-${stack.appPort}`;

const stacks = Array.from({ length: WORKERS }, (_, index) => stackFor(index));

let replSet: MongoMemoryReplSet | undefined;
let proxy: Server | undefined;
const fakes: FakeServices[] = [];
const children: ChildProcess[] = [];
let shuttingDown = false;

const log = (message: string) => console.log(`[e2e] ${message}`);

const run = (command: string, args: string[], cwd?: string) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: "inherit" });

    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`)),
    );
  });

const waitUntilAnswers = async (url: string) => {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return;
    } catch {
      // still binding
    }
    await delay(250);
  }

  throw new Error(`${url} never answered`);
};

let dbPath: string | undefined;
let serving: CpuSample | undefined;

const shutdown = async (code: number) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (serving) {
    const cpu = cpuBetween(serving, sampleCpu());
    log(
      `cpu over ${cpu.seconds}s of serving: host ${cpu.hostBusy}% busy, proxy and fakes ${cpu.selfOfOneCore}% of one core`,
    );
  }

  for (const child of children) child.kill("SIGTERM");
  if (APP_IMAGE) {
    spawnSync("docker", ["rm", "-f", ...stacks.map(containerOf)], {
      stdio: "ignore",
    });
  }
  proxy?.close();
  await Promise.all(fakes.map((fake) => fake.stop()));
  await replSet?.stop();
  if (dbPath) rmSync(dbPath, { recursive: true, force: true });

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

const startDatabase = async () => {
  const root = process.env.E2E_MONGO_DB_PATH;
  if (root) dbPath = mkdtempSync(path.join(root, "mongo-"));
  log(`starting MongoDB replica set on port ${MONGO_PORT}`);
  replSet = await MongoMemoryReplSet.create({
    replSet: { name: MONGO_REPLICA_SET, count: 1, dbName: stacks[0].dbName },
    instanceOpts: [
      {
        port: MONGO_PORT,
        ...(dbPath && { dbPath }),
      },
    ],
  });
};

const prepareDatabases = async () => {
  log(`pushing the Prisma schema to ${stacks[0].databaseUrl}`);
  await run("pnpm", ["exec", "prisma", "db", "push", "--skip-generate"]);
  await run("pnpm", ["script:create-payout-line-item-index"]);
  await run("pnpm", ["script:create-payout-transfer-index"]);

  log("seeding the admin user");
  await run("pnpm", ["exec", "tsx", "tests/setup/seed-admin.ts"]);

  const client = await MongoClient.connect(stacks[0].databaseUrl);
  try {
    const template = client.db(stacks[0].dbName);
    await Promise.all(
      stacks
        .slice(1)
        .map((stack) => cloneDatabase(template, client.db(stack.dbName))),
    );
  } finally {
    await client.close();
  }
  log(`cloned the database for ${WORKERS} workers`);
};

const startRedirect = async (stack: Stack) => {
  keep(
    spawn(
      "node",
      ["--experimental-strip-types", `${REDIRECT_SERVICE_DIR}/src/server.ts`],
      {
        env: {
          ...env,
          MONGODB_URL: stack.databaseUrl,
          MONGODB_DB: stack.dbName,
          PORT: String(stack.shortLinkPort),
        },
        stdio: "inherit",
      },
    ),
  );
  await waitUntilAnswers(`${stack.shortLinkBaseUrl}/health`);
};

const startApp = async (stack: Stack) => {
  keep(
    APP_IMAGE
      ? spawn(
          "docker",
          [
            "run",
            "--rm",
            "--init",
            "--network=host",
            `--name=${containerOf(stack)}`,
            ...Object.entries(stackEnv(stack)).flatMap(([key, value]) => [
              "-e",
              `${key}=${value}`,
            ]),
            APP_IMAGE,
          ],
          { stdio: "inherit" },
        )
      : spawn(NEXT_BIN, ["start"], {
          env: { ...process.env, ...stackEnv(stack) },
          stdio: "inherit",
        }),
  );
  await waitUntilAnswers(`${stack.appUrl}/login`);
};

const main = async () => {
  log(`host: ${cpus().length} x ${cpus()[0]?.model}`);
  const release = await acquireSlot({
    onWait: () => log(`all ${SLOT_COUNT} sandbox slots are busy, waiting`),
  });
  process.on("exit", release);

  const imageLoaded =
    APP_IMAGE && APP_IMAGE_LOADER
      ? run(APP_IMAGE_LOADER, [APP_IMAGE])
      : Promise.resolve();
  imageLoaded.catch((error) => {
    console.error("[e2e] loading the app image failed", error);
    void shutdown(1);
  });

  await startDatabase();

  // A full install, not --prod: the sandbox shares the working tree with local
  // development, and a prod-only install would prune the service's dev deps
  // and break `pnpm test` in services/redirect until the next install.
  log("installing the redirect service");
  await Promise.all([
    prepareDatabases(),
    run("pnpm", ["install", "--frozen-lockfile"], REDIRECT_SERVICE_DIR),
  ]);

  for (const stack of stacks) {
    fakes.push(await startFakeServices(stack.fakePort));
  }
  await Promise.all(stacks.map(startRedirect));

  if (APP_IMAGE) {
    await imageLoaded;
    log(`starting ${WORKERS} app servers from the image ${APP_IMAGE}`);
  } else {
    log("building the app");
    await run("pnpm", ["exec", "tsx", "tests/setup/build.ts"]);
    log(`starting ${WORKERS} app servers`);
  }
  await Promise.all(stacks.map(startApp));

  proxy = await startProxy(
    APP_PORT,
    stacks.map((stack) => stack.appUrl),
  );
  log(`serving ${WORKERS} workers on port ${APP_PORT}`);
  serving = sampleCpu();
};

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown(0);
  });
}

main().catch(async (error) => {
  console.error("[e2e] sandbox failed to start", error);
  await shutdown(1);
});
