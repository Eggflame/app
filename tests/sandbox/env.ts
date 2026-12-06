import {
  APP_PORT,
  FAKE_PORT,
  MONGO_PORT,
  MONGO_REPLICA_SET,
  PORT_BLOCK,
  portFromEnv,
  SHORT_LINK_PORT,
  sandboxEnv,
} from "../setup/sandbox";
import { CLOCK_FILE } from "./paths";

const OFFSET = PORT_BLOCK ? 10 : 100;
const MONGO_OFFSET = PORT_BLOCK ? 10 : 1;

export const SANDBOX_MONGO_PORT = portFromEnv(
  "SANDBOX_MONGO_PORT",
  MONGO_PORT + MONGO_OFFSET,
);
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

export const SANDBOX_DB_NAME = "eggflame_sandbox";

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
  ...(process.env.SANDBOX_NOW && { NODE_OPTIONS: `--import ${CLOCK_FILE}` }),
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
