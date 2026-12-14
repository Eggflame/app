import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "dotenv";
import {
  APP_PORT,
  FAKE_PORT,
  MONGO_REPLICA_SET,
  PORT_BLOCK,
  portFromEnv,
  SHORT_LINK_PORT,
  sandboxEnv,
} from "../setup/sandbox";
import { ROOT_DIR } from "./paths";

const OFFSET = PORT_BLOCK ? 10 : 100;

/** One MongoDB per machine, below the first port block of every worktree. */
export const SANDBOX_MONGO_PORT = portFromEnv("SANDBOX_MONGO_PORT", 19027);
export const SANDBOX_APP_PORT = portFromEnv(
  "SANDBOX_APP_PORT",
  APP_PORT + OFFSET,
);
export const SANDBOX_FAKE_PORT = portFromEnv(
  "SANDBOX_FAKE_PORT",
  FAKE_PORT + OFFSET,
);
export const SANDBOX_SHORT_LINK_PORT = portFromEnv(
  "SANDBOX_SHORT_LINK_PORT",
  SHORT_LINK_PORT + OFFSET,
);

export const sandboxDbNameFor = (root: string) =>
  `eggflame_sandbox_${createHash("sha1").update(root).digest("hex").slice(0, 12)}`;

export const SANDBOX_DB_NAME = sandboxDbNameFor(ROOT_DIR);

export const SANDBOX_BASE_URL = `http://127.0.0.1:${SANDBOX_APP_PORT}`;
export const SANDBOX_FAKE_SERVICES_URL = `http://127.0.0.1:${SANDBOX_FAKE_PORT}`;
export const SANDBOX_SHORT_LINK_BASE_URL = `http://127.0.0.1:${SANDBOX_SHORT_LINK_PORT}`;
export const SANDBOX_DATABASE_URL = `mongodb://127.0.0.1:${SANDBOX_MONGO_PORT}/${SANDBOX_DB_NAME}?replicaSet=${MONGO_REPLICA_SET}`;

export const sandboxAppEnv: Record<string, string> = {
  ...sandboxEnv,
  PORT: String(SANDBOX_APP_PORT),
  DATABASE_URL: SANDBOX_DATABASE_URL,
  BETTER_AUTH_URL: SANDBOX_BASE_URL,
  NEXT_PUBLIC_APP_URL: SANDBOX_BASE_URL,
  STRIPE_API_BASE_URL: SANDBOX_FAKE_SERVICES_URL,
  SHORT_LINK_BASE_URL: SANDBOX_SHORT_LINK_BASE_URL,
  SANDBOX_DEV_ORIGIN: "127.0.0.1",
};

// The fixture layer reads its targets from the E2E_* overrides at import time,
// so a seed process started with these values talks to the sandbox instead.
const fixtureEnv: Record<string, string> = {
  E2E_MONGO_PORT: String(SANDBOX_MONGO_PORT),
  E2E_MONGO_DB_NAME: SANDBOX_DB_NAME,
  E2E_APP_PORT: String(SANDBOX_APP_PORT),
  E2E_FAKE_PORT: String(SANDBOX_FAKE_PORT),
  E2E_SHORT_LINK_PORT: String(SANDBOX_SHORT_LINK_PORT),
};

export const seedProcessEnv = {
  ...process.env,
  ...sandboxAppEnv,
  ...fixtureEnv,
};

const SANDBOX_OWNED = [
  "DATABASE_URL",
  "PORT",
  "BETTER_AUTH_URL",
  "NEXT_PUBLIC_APP_URL",
];

export const keysEnv = (
  file = path.join(ROOT_DIR, ".env.local"),
): Record<string, string> => {
  if (!existsSync(file)) {
    throw new Error(`--keys reads ${file}, which does not exist`);
  }
  const keys = parse(readFileSync(file));
  for (const name of SANDBOX_OWNED) delete keys[name];
  if (keys.STRIPE_API_KEY?.startsWith("sk_live_")) {
    throw new Error("--keys takes a Stripe test key, not a live key");
  }
  return keys;
};

export const appEnvWith = (keys: Record<string, string>) => {
  const env = { ...sandboxAppEnv, ...keys };
  if (keys.STRIPE_API_KEY) delete env.STRIPE_API_BASE_URL;
  return env;
};
