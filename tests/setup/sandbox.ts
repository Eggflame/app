/**
 * Single source of truth for the ports, databases and env of the sandbox and
 * the e2e suite.
 *
 * The Playwright process, the e2e web server (`tests/setup/server.ts`) and the
 * sandbox daemon all import this module, so every process derives the same
 * ports and database names without passing state. The main checkout uses fixed
 * ports. A linked worktree derives its ports from its path.
 */

import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import path from "node:path";

export const portFromEnv = (name: string, fallback: number): number => {
  const raw = process.env[name];
  return raw ? Number.parseInt(raw, 10) : fallback;
};

const ROOT_DIR = path.resolve(__dirname, "../..");

const BLOCK_SIZE = 20;
const BLOCK_COUNT = 700;
const FIRST_BLOCK = 20_000;

export const portBlockFor = (root: string): number => {
  const hash = createHash("sha1").update(root).digest().readUInt32BE(0);
  return FIRST_BLOCK + (hash % BLOCK_COUNT) * BLOCK_SIZE;
};

// A linked git worktree has a `.git` file, not a directory.
export const linkedWorktreeBlock = (root: string): number | undefined => {
  const git = statSync(path.join(root, ".git"), { throwIfNoEntry: false });
  return git?.isFile() ? portBlockFor(root) : undefined;
};

export const PORT_BLOCK = linkedWorktreeBlock(ROOT_DIR);

/**
 * The MongoDB every sandbox and e2e run on the machine shares, below the first
 * port block. Deliberately not 27017 so a locally running mongod is never
 * touched.
 */
export const MONGO_PORT = portFromEnv(
  "E2E_MONGO_PORT",
  portFromEnv("SANDBOX_MONGO_PORT", 19027),
);

export const MONGO_REPLICA_SET = "rs0";

export const worktreeHash = (root: string) =>
  createHash("sha1").update(root).digest("hex").slice(0, 12);

const BASE_DB_NAME =
  process.env.E2E_MONGO_DB_NAME ?? `eggflame_e2e_${worktreeHash(ROOT_DIR)}`;

export const databaseUrlFor = (dbName: string) =>
  `mongodb://127.0.0.1:${MONGO_PORT}/${dbName}?replicaSet=${MONGO_REPLICA_SET}`;

/** Seeded once per run and cloned into the database of every worker. */
export const TEMPLATE_DB_NAME = `${BASE_DB_NAME}_template`;

/**
 * The public origin of the sandbox and of every e2e worker.
 * `NEXT_PUBLIC_APP_URL` is inlined at build time, so one build serves one
 * origin. The sandbox's proxy on this port routes a request with
 * `WORKER_HEADER` to that worker's app and any other request to the sandbox's
 * own app. Away from `pnpm dev` on 3000 and the b2b-portal sandbox on 3100.
 */
export const APP_PORT = portFromEnv(
  "E2E_APP_PORT",
  PORT_BLOCK ? PORT_BLOCK + 1 : 3110,
);

export const BASE_URL = `http://127.0.0.1:${APP_PORT}`;

export const WORKER_HEADER = "x-e2e-worker";

/** A linked worktree has 20 ports, and the sandbox app takes block+11 to +13. */
export const MAX_WORKERS = 4;

export const WORKERS = portFromEnv("E2E_WORKERS", MAX_WORKERS);

if (!(WORKERS >= 1 && WORKERS <= MAX_WORKERS)) {
  throw new Error(`E2E_WORKERS must be 1 to ${MAX_WORKERS}, got ${WORKERS}`);
}

const FAKE_PORT_0 = portFromEnv(
  "E2E_FAKE_PORT",
  PORT_BLOCK ? PORT_BLOCK + 2 : 3112,
);

const SHORT_LINK_PORT_0 = portFromEnv(
  "E2E_SHORT_LINK_PORT",
  PORT_BLOCK ? PORT_BLOCK + 3 : 3114,
);

/**
 * Everything one Playwright worker owns: a database on the shared replica
 * set, an app server behind the proxy, a fake Stripe and a redirect service.
 * Worker 0 keeps the ports and database name the suite had before workers.
 */
export const stackFor = (index: number) => {
  const block = PORT_BLOCK ?? 3110;
  const appPort = block + (PORT_BLOCK ? 4 : 10) + index;
  const fakePort = index ? block + 13 + index : FAKE_PORT_0;
  const shortLinkPort = index ? block + 16 + index : SHORT_LINK_PORT_0;
  const dbName = index ? `${BASE_DB_NAME}_${index}` : BASE_DB_NAME;
  return {
    index,
    appPort,
    appUrl: `http://127.0.0.1:${appPort}`,
    fakePort,
    fakeServicesUrl: `http://127.0.0.1:${fakePort}`,
    shortLinkPort,
    shortLinkBaseUrl: `http://127.0.0.1:${shortLinkPort}`,
    dbName,
    databaseUrl: databaseUrlFor(dbName),
  };
};

export type Stack = ReturnType<typeof stackFor>;

/** Playwright sets this in each worker. Every other process is worker 0. */
const PARALLEL_INDEX = process.env.TEST_PARALLEL_INDEX;

export const WORKER_INDEX = Number.parseInt(PARALLEL_INDEX ?? "0", 10);

if (WORKER_INDEX >= WORKERS) {
  throw new Error(
    `Playwright worker ${WORKER_INDEX} has no stack: the sandbox runs ${WORKERS}. Set E2E_WORKERS instead of --workers.`,
  );
}

const stack = stackFor(WORKER_INDEX);

/**
 * Outside a Playwright worker there is no header, so the sandbox seed reaches
 * the sandbox's own app through the proxy.
 */
export const WORKER_HEADERS: Record<string, string> =
  PARALLEL_INDEX === undefined ? {} : { [WORKER_HEADER]: String(WORKER_INDEX) };

export const MONGO_DB_NAME = stack.dbName;

/**
 * The fake external-services server (`tests/fakes`) of this worker. Its app
 * is pointed at it via STRIPE_API_BASE_URL, so no Stripe call can ever reach
 * the real API.
 */
export const FAKE_PORT = stack.fakePort;

export const FAKE_SERVICES_URL = stack.fakeServicesUrl;

/**
 * Prisma's MongoDB connector needs a replica set (it uses transactions), so
 * the sandbox runs a single-node one and the URL names it explicitly.
 */
export const DATABASE_URL = stack.databaseUrl;

/**
 * Origin the tracked short links are rendered from. Deliberately not the
 * app's own port, because specs assert the URL is built from the configured
 * base rather than from the request.
 */
export const SHORT_LINK_PORT = stack.shortLinkPort;

export const SHORT_LINK_BASE_URL = stack.shortLinkBaseUrl;

export const ADMIN_EMAIL = "admin@eggflame.com";
export const ADMIN_PASSWORD = "HelloWorld123!";

/**
 * Dummy values for every variable the app reads. Nothing here reaches a real
 * service: all SCW_* variables stay unset so `src/lib/email.ts` falls back to
 * the logger provider, and STRIPE_API_BASE_URL redirects the Stripe SDK to the
 * fake server of the stack.
 *
 * Better Auth's rate limiter is off in the sandbox. Specs sign in and verify
 * magic links many times per minute from one IP. That trips the 5-per-minute
 * rule for `/magic-link/verify`.
 */
export const stackEnv = (target: Stack): Record<string, string> => ({
  PORT: String(target.appPort),
  DATABASE_URL: target.databaseUrl,
  BETTER_AUTH_SECRET: "e2e-sandbox-secret-e2e-sandbox-secret",
  BETTER_AUTH_URL: BASE_URL,
  NEXT_PUBLIC_APP_URL: BASE_URL,
  STRIPE_API_KEY: "sk_test_sandbox",
  STRIPE_PLATFORM_WEBHOOK_SECRET: "whsec_platform_test",
  STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_connect_test",
  STRIPE_API_BASE_URL: target.fakeServicesUrl,
  SHORT_LINK_BASE_URL: target.shortLinkBaseUrl,
  DISABLE_RATE_LIMIT: "true",
  API_KEY_RATE_LIMIT_MAX: "20",
  SKIP_BUILD_TYPECHECK: "true",
});

export const sandboxEnv: Record<string, string> = {
  ...stackEnv(stack),
  PORT: String(APP_PORT),
};

/** For `browser.newContext()`, which does not read the config's `use`. */
export const CONTEXT_OPTIONS = {
  baseURL: BASE_URL,
  extraHTTPHeaders: WORKER_HEADERS,
};
