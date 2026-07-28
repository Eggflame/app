/**
 * Web-server wrapper used as Playwright's `webServer.command`.
 *
 * Playwright starts (and waits for) `webServer` *before* it runs `globalSetup`,
 * so a global setup cannot provision the database the app needs to boot. This
 * wrapper owns the whole sandbox instead, in strict order:
 *
 *   1. boot an in-memory MongoDB replica set on a fixed port
 *   2. `prisma db push` so every index from the schema exists
 *   3. seed the admin user the specs log in as
 *   4. start the fake external services (Stripe) on the fake-services port
 *   5. `next build` (the app under test is always a production build)
 *   6. `next start`
 *
 * Everything runs against dummy secrets from `tests/setup/sandbox.ts`; no
 * external service is contacted. Playwright terminates this process when the
 * run finishes, and the signal handlers below stop MongoDB and the app.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { type FakeServices, startFakeServices } from "../fakes";
import {
  DATABASE_URL,
  FAKE_PORT,
  MONGO_DB_NAME,
  MONGO_PORT,
  MONGO_REPLICA_SET,
  sandboxEnv,
} from "./sandbox";

const env = { ...process.env, ...sandboxEnv };

let replSet: MongoMemoryReplSet | undefined;
let fakes: FakeServices | undefined;
let app: ChildProcess | undefined;
let shuttingDown = false;

const run = (command: string, args: string[]) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: "inherit" });

    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`)),
    );
  });

const shutdown = async (code: number) => {
  if (shuttingDown) return;
  shuttingDown = true;

  app?.kill("SIGTERM");
  await fakes?.stop();
  await replSet?.stop();

  process.exit(code);
};

const main = async () => {
  console.log(`[e2e] starting MongoDB replica set on port ${MONGO_PORT}`);
  replSet = await MongoMemoryReplSet.create({
    replSet: { name: MONGO_REPLICA_SET, count: 1, dbName: MONGO_DB_NAME },
    instanceOpts: [{ port: MONGO_PORT }],
  });

  console.log(`[e2e] pushing the Prisma schema to ${DATABASE_URL}`);
  await run("pnpm", ["exec", "prisma", "db", "push", "--skip-generate"]);

  console.log("[e2e] seeding the admin user");
  await run("pnpm", ["exec", "tsx", "tests/setup/seed-admin.ts"]);

  console.log(`[e2e] starting fake external services on port ${FAKE_PORT}`);
  fakes = await startFakeServices(FAKE_PORT);

  console.log("[e2e] building the app");
  await run("pnpm", ["exec", "next", "build"]);

  console.log("[e2e] starting the app");
  app = spawn("pnpm", ["exec", "next", "start"], { env, stdio: "inherit" });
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
