import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { inject } from "vitest";
import { prepareWorkerDatabase } from "../setup/database";
import { sandboxEnv } from "../setup/sandbox";
import { databaseUrlFor, TEMPLATE_DB } from "./global-setup";

/**
 * Each test file gets its own database, cloned from the template the global
 * setup pushed the schema into and seeded, and its own fake Stripe.
 */
export const DB_NAME = `integration_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
export const DATABASE_URL = databaseUrlFor(inject("mongoUri"), DB_NAME);

export const PLATFORM_WEBHOOK_SECRET =
  sandboxEnv.STRIPE_PLATFORM_WEBHOOK_SECRET;

export function integrationEnv(
  fakeServicesUrl: string,
): Record<string, string> {
  return {
    DATABASE_URL,
    TEST_DATABASE_URL: DATABASE_URL,
    DOTENV_CONFIG_PATH: "/dev/null",
    BETTER_AUTH_SECRET: sandboxEnv.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: "http://127.0.0.1:3000",
    NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3000",
    STRIPE_API_KEY: sandboxEnv.STRIPE_API_KEY,
    STRIPE_PLATFORM_WEBHOOK_SECRET: PLATFORM_WEBHOOK_SECRET,
    STRIPE_CONNECT_WEBHOOK_SECRET: sandboxEnv.STRIPE_CONNECT_WEBHOOK_SECRET,
    STRIPE_API_BASE_URL: fakeServicesUrl,
    SHORT_LINK_BASE_URL: "http://127.0.0.1:3001",
    DISABLE_RATE_LIMIT: "true",
    LOG_LEVEL: process.env.LOG_LEVEL ?? "silent",
  };
}

export async function withMongo<T>(use: (client: MongoClient) => Promise<T>) {
  const client = await MongoClient.connect(DATABASE_URL);
  try {
    return await use(client);
  } finally {
    await client.close();
  }
}

const prepareDatabase = (refill: boolean) =>
  withMongo((client) =>
    prepareWorkerDatabase(client.db(TEMPLATE_DB), client.db(DB_NAME), {
      refill,
    }),
  );

export const createDatabase = () => prepareDatabase(false);

export const refillDatabase = () => prepareDatabase(true);

export async function dropDatabase(): Promise<void> {
  await withMongo((client) => client.db(DB_NAME).dropDatabase());
}

export async function wipeDatabase(): Promise<void> {
  await withMongo(async (client) => {
    const db = client.db(DB_NAME);
    const collections = await db
      .listCollections({ type: "collection" }, { nameOnly: true })
      .toArray();
    await Promise.all(
      collections
        .filter(({ name }) => !name.startsWith("system."))
        .map(({ name }) => db.collection(name).deleteMany({})),
    );
  });
}
