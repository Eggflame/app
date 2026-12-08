/**
 * Web-server wrapper used as Playwright's `webServer.command`.
 *
 * Playwright starts (and waits for) `webServer` *before* it runs `globalSetup`,
 * so a global setup cannot provision the database the app needs to boot. This
 * wrapper owns the whole sandbox instead, in strict order:
 *
 *   1. boot an in-memory MongoDB replica set on a fixed port
 *   2. `prisma db push` so every index from the schema exists, then the
 *      partial unique indexes on `payout.lineItemId` and `payout.stripeTransferId`
 *      the schema cannot express
 *   3. seed the admin user the specs log in as
 *   4. start the fake external services (Stripe) on the fake-services port
 *   5. install and start the redirect service on the short-link port, reading
 *      the same database (`services/redirect` is a standalone package with its
 *      own lockfile, so its dependencies are not in the root install)
 *   6. `next build` (the app under test is always a production build)
 *   7. `next start`
 *
 * With `E2E_APP_IMAGE` set, steps 6 and 7 run that Docker image instead, so CI
 * tests the image it deploys.
 *
 * Everything runs against dummy secrets from `tests/setup/sandbox.ts`; no
 * external service is contacted. Playwright terminates this process when the
 * run finishes, and the signal handlers below stop MongoDB and the app.
 */

import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { type FakeServices, startFakeServices } from "../fakes";
import {
  DATABASE_URL,
  FAKE_PORT,
  MONGO_DB_NAME,
  MONGO_PORT,
  MONGO_REPLICA_SET,
  SHORT_LINK_BASE_URL,
  SHORT_LINK_PORT,
  sandboxEnv,
} from "./sandbox";
import { acquireSlot, SLOT_COUNT } from "./slots";

const env = { ...process.env, ...sandboxEnv };

const REDIRECT_SERVICE_DIR = "services/redirect";
const APP_IMAGE = process.env.E2E_APP_IMAGE;
const APP_CONTAINER = `e2e-app-${process.pid}`;

const redirectEnv = {
  ...env,
  MONGODB_URL: DATABASE_URL,
  MONGODB_DB: MONGO_DB_NAME,
  PORT: String(SHORT_LINK_PORT),
};

let replSet: MongoMemoryReplSet | undefined;
let fakes: FakeServices | undefined;
let redirect: ChildProcess | undefined;
let app: ChildProcess | undefined;
let shuttingDown = false;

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

const waitForRedirectService = async () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${SHORT_LINK_BASE_URL}/health`);
      if (response.ok) return;
    } catch {
      // still binding
    }
    await delay(250);
  }

  throw new Error(
    `the redirect service never answered on ${SHORT_LINK_BASE_URL}/health`,
  );
};

const shutdown = async (code: number) => {
  if (shuttingDown) return;
  shuttingDown = true;

  app?.kill("SIGTERM");
  if (APP_IMAGE) spawnSync("docker", ["rm", "-f", APP_CONTAINER]);
  redirect?.kill("SIGTERM");
  await fakes?.stop();
  await replSet?.stop();

  process.exit(code);
};

const main = async () => {
  const release = await acquireSlot({
    onWait: () =>
      console.log(`[e2e] all ${SLOT_COUNT} sandbox slots are busy, waiting`),
  });
  process.on("exit", release);

  console.log(`[e2e] starting MongoDB replica set on port ${MONGO_PORT}`);
  replSet = await MongoMemoryReplSet.create({
    replSet: { name: MONGO_REPLICA_SET, count: 1, dbName: MONGO_DB_NAME },
    instanceOpts: [{ port: MONGO_PORT }],
  });

  console.log(`[e2e] pushing the Prisma schema to ${DATABASE_URL}`);
  await run("pnpm", ["exec", "prisma", "db", "push", "--skip-generate"]);
  await run("pnpm", ["script:create-payout-line-item-index"]);
  await run("pnpm", ["script:create-payout-transfer-index"]);

  console.log("[e2e] seeding the admin user");
  await run("pnpm", ["exec", "tsx", "tests/setup/seed-admin.ts"]);

  console.log(`[e2e] starting fake external services on port ${FAKE_PORT}`);
  fakes = await startFakeServices(FAKE_PORT);

  console.log("[e2e] installing the redirect service");
  // A full install, not --prod: the sandbox shares the working tree with local
  // development, and a prod-only install would prune the service's dev deps
  // and break `pnpm test` in services/redirect until the next install.
  await run("pnpm", ["install", "--frozen-lockfile"], REDIRECT_SERVICE_DIR);

  console.log(`[e2e] starting the redirect service on port ${SHORT_LINK_PORT}`);
  redirect = spawn(
    "node",
    ["--experimental-strip-types", `${REDIRECT_SERVICE_DIR}/src/server.ts`],
    { env: redirectEnv, stdio: "inherit" },
  );
  redirect.on("exit", (code) => shutdown(code ?? 0));
  await waitForRedirectService();

  if (APP_IMAGE) {
    console.log(`[e2e] starting the app from the image ${APP_IMAGE}`);
    const envArgs = Object.entries(sandboxEnv).flatMap(([key, value]) => [
      "-e",
      `${key}=${value}`,
    ]);
    app = spawn(
      "docker",
      [
        "run",
        "--rm",
        "--init",
        "--network=host",
        `--name=${APP_CONTAINER}`,
      ].concat(envArgs, APP_IMAGE),
      { stdio: "inherit" },
    );
  } else {
    console.log("[e2e] building the app");
    await run("pnpm", ["exec", "tsx", "tests/setup/build.ts"]);

    console.log("[e2e] starting the app");
    app = spawn("pnpm", ["exec", "next", "start"], { env, stdio: "inherit" });
  }
  app.on("exit", (code) => shutdown(code ?? 0));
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
