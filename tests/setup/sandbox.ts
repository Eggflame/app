/**
 * Single source of truth for the end-to-end sandbox.
 *
 * Both the Playwright process and the web-server wrapper (a separate process,
 * see `tests/setup/server.ts`) import this module, so the MongoDB port and the
 * database name are derivable on both sides without passing state between
 * processes. The main checkout uses fixed ports. A linked worktree derives its
 * ports from its path.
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
const BLOCK_COUNT = 1_400;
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

/** Deliberately not 27017 so a locally running mongod is never touched. */
export const MONGO_PORT = portFromEnv("E2E_MONGO_PORT", PORT_BLOCK ?? 27031);

export const MONGO_REPLICA_SET = "rs0";

export const MONGO_DB_NAME = process.env.E2E_MONGO_DB_NAME ?? "eggflame_e2e";

/** Away from `pnpm dev` on 3000 and the b2b-portal sandbox on 3100. */
export const APP_PORT = portFromEnv(
  "E2E_APP_PORT",
  PORT_BLOCK ? PORT_BLOCK + 1 : 3110,
);

export const BASE_URL = `http://127.0.0.1:${APP_PORT}`;

/**
 * Fixed port for the fake external-services server (`tests/fakes`). The app
 * under test is pointed at it via STRIPE_API_BASE_URL, so no Stripe call can
 * ever reach the real API.
 */
export const FAKE_PORT = portFromEnv(
  "E2E_FAKE_PORT",
  PORT_BLOCK ? PORT_BLOCK + 2 : 3112,
);

export const FAKE_SERVICES_URL = `http://127.0.0.1:${FAKE_PORT}`;

/**
 * Prisma's MongoDB connector needs a replica set (it uses transactions), so
 * the sandbox runs a single-node one and the URL names it explicitly.
 */
export const DATABASE_URL = `mongodb://127.0.0.1:${MONGO_PORT}/${MONGO_DB_NAME}?replicaSet=${MONGO_REPLICA_SET}`;

/**
 * Origin the tracked short links are rendered from. No hostname is ever
 * simulated locally, so this is a loopback port rather than a fake domain: the
 * redirect service will bind it once it exists. Deliberately not the app's own
 * port, because specs assert the URL is built from the configured base rather
 * than from the request.
 */
export const SHORT_LINK_PORT = portFromEnv(
  "E2E_SHORT_LINK_PORT",
  PORT_BLOCK ? PORT_BLOCK + 3 : 3114,
);

export const SHORT_LINK_BASE_URL = `http://127.0.0.1:${SHORT_LINK_PORT}`;

export const ADMIN_EMAIL = "admin@eggflame.com";
export const ADMIN_PASSWORD = "HelloWorld123!";

/**
 * Dummy values for every variable the app reads. Nothing here reaches a real
 * service: all SCW_* variables stay unset so `src/lib/email.ts` falls back to
 * the logger provider, and STRIPE_API_BASE_URL redirects the Stripe SDK to the
 * fake server started by `tests/setup/server.ts`.
 *
 * Better Auth's rate limiter is off in the sandbox. Specs sign in and verify
 * magic links many times per minute from one IP. That trips the 5-per-minute
 * rule for `/magic-link/verify`.
 */
export const sandboxEnv: Record<string, string> = {
  PORT: String(APP_PORT),
  DATABASE_URL,
  BETTER_AUTH_SECRET: "e2e-sandbox-secret-e2e-sandbox-secret",
  BETTER_AUTH_URL: BASE_URL,
  NEXT_PUBLIC_APP_URL: BASE_URL,
  STRIPE_API_KEY: "sk_test_sandbox",
  STRIPE_PLATFORM_WEBHOOK_SECRET: "whsec_platform_test",
  STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_connect_test",
  STRIPE_API_BASE_URL: FAKE_SERVICES_URL,
  SHORT_LINK_BASE_URL,
  DISABLE_RATE_LIMIT: "true",
  API_KEY_RATE_LIMIT_MAX: "20",
  SKIP_BUILD_TYPECHECK: "true",
};
