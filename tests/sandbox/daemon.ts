import { type ChildProcess, spawn } from "node:child_process";
import path from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { type FakeServices, startFakeServices } from "../fakes";
import { MONGO_REPLICA_SET } from "../setup/sandbox";
import { acquireSlot, SLOT_COUNT } from "../setup/slots";
import {
  SANDBOX_BASE_URL,
  SANDBOX_DATABASE_URL,
  SANDBOX_DB_NAME,
  SANDBOX_FAKE_PORT,
  SANDBOX_MONGO_PORT,
  SANDBOX_SHORT_LINK_BASE_URL,
  SANDBOX_SHORT_LINK_PORT,
  sandboxAppEnv,
} from "./env";
import { ROOT_DIR } from "./paths";
import { run, seedScenario, waitUntilAnswers } from "./process";

const env = {
  ...process.env,
  ...sandboxAppEnv,
  NEXT_TELEMETRY_DISABLED: "1",
};

const REDIRECT_SERVICE_DIR = "services/redirect";

let replSet: MongoMemoryReplSet | undefined;
let fakes: FakeServices | undefined;
let redirect: ChildProcess | undefined;
let app: ChildProcess | undefined;
let shuttingDown = false;
let lastActivityAt = Date.now();

const IDLE_MS = Number(process.env.SANDBOX_IDLE_MINUTES ?? 30) * 60_000;

const log = (message: string) => console.log(`[sandbox] ${message}`);

const shutdown = async (code: number) => {
  if (shuttingDown) return;
  shuttingDown = true;
  log("stopping");

  app?.kill("SIGTERM");
  redirect?.kill("SIGTERM");
  await fakes?.stop();
  await replSet?.stop();

  process.exit(code);
};

const startDatabase = async () => {
  log(`starting MongoDB replica set on port ${SANDBOX_MONGO_PORT}`);
  replSet = await MongoMemoryReplSet.create({
    replSet: { name: MONGO_REPLICA_SET, count: 1, dbName: SANDBOX_DB_NAME },
    instanceOpts: [{ port: SANDBOX_MONGO_PORT }],
  });

  log(`pushing the Prisma schema to ${SANDBOX_DATABASE_URL}`);
  await run("pnpm", ["exec", "prisma", "db", "push", "--skip-generate"], {
    cwd: ROOT_DIR,
    env,
  });
  await run("pnpm", ["script:create-payout-line-item-index"], {
    cwd: ROOT_DIR,
    env,
  });
  await run("pnpm", ["script:create-payout-transfer-index"], {
    cwd: ROOT_DIR,
    env,
  });
  log("database ready");
};

const startRedirect = async () => {
  log("installing the redirect service");
  await run("pnpm", ["install", "--frozen-lockfile"], {
    cwd: `${ROOT_DIR}/${REDIRECT_SERVICE_DIR}`,
    env,
  });

  log(`starting the redirect service on port ${SANDBOX_SHORT_LINK_PORT}`);
  redirect = spawn(
    "node",
    ["--experimental-strip-types", `${REDIRECT_SERVICE_DIR}/src/server.ts`],
    {
      cwd: ROOT_DIR,
      env: {
        ...env,
        MONGODB_URL: SANDBOX_DATABASE_URL,
        MONGODB_DB: SANDBOX_DB_NAME,
        PORT: String(SANDBOX_SHORT_LINK_PORT),
      },
      stdio: "inherit",
    },
  );
  redirect.on("exit", (code) => shutdown(code ?? 1));
  await waitUntilAnswers(`${SANDBOX_SHORT_LINK_BASE_URL}/health`, 15_000);
  log("redirect service ready");
};

const startApp = async () => {
  log(`starting next dev on ${SANDBOX_BASE_URL}`);
  app = spawn(
    path.join(ROOT_DIR, "node_modules/.bin/next"),
    ["dev", "--turbo", "-p", String(sandboxAppEnv.PORT)],
    { cwd: ROOT_DIR, env, stdio: ["ignore", "pipe", "pipe"] },
  );
  for (const stream of [app.stdout, app.stderr]) {
    stream?.on("data", (chunk: Buffer) => {
      lastActivityAt = Date.now();
      process.stdout.write(chunk);
    });
  }
  app.on("exit", (code) => shutdown(code ?? 1));
  await waitUntilAnswers(`${SANDBOX_BASE_URL}/login`, 180_000);
  log("app ready");
};

const main = async () => {
  const release = await acquireSlot({
    onWait: () => log(`all ${SLOT_COUNT} sandbox slots are busy, waiting`),
  });
  process.on("exit", release);

  const startedAt = Date.now();

  log(`starting fake external services on port ${SANDBOX_FAKE_PORT}`);
  fakes = await startFakeServices(SANDBOX_FAKE_PORT);

  await Promise.all([
    startApp(),
    startDatabase().then(() => {
      log('seeding scenario "default"');
      return Promise.all([startRedirect(), seedScenario("default")]);
    }),
  ]);

  log(`ready in ${Math.round((Date.now() - startedAt) / 1000)} s`);

  setInterval(() => {
    if (Date.now() - lastActivityAt < IDLE_MS) return;
    log("idle, stopping");
    void shutdown(0);
  }, 30_000).unref();
};

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown(0);
  });
}

main().catch(async (error) => {
  console.error("[sandbox] failed to start", error);
  await shutdown(1);
});
