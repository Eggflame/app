import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { BSON, type Db, MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { PREVIEW_ADMIN_EMAIL, previewPasswordProblems } from "./preview-admin";

const DB_NAME = "preview";

type CollectionSeed = { docs: unknown[]; indexes: unknown[] };

async function exportDatabase(db: Db): Promise<Record<string, CollectionSeed>> {
  const seed: Record<string, CollectionSeed> = {};
  const collections = await db
    .listCollections({ type: "collection" }, { nameOnly: true })
    .toArray();
  for (const { name } of collections) {
    if (name.startsWith("system.")) continue;
    const collection = db.collection(name);
    const indexes = (await collection.listIndexes().toArray())
      .filter((index) => index.name !== "_id_")
      .map(({ v: _v, ns: _ns, ...index }) => index);
    seed[name] = { docs: await collection.find().toArray(), indexes };
  }
  return seed;
}

const run = (command: string, args: string[], env: NodeJS.ProcessEnv) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`)),
    );
  });

async function main() {
  const [out] = process.argv.slice(2);
  const password = process.env.PREVIEW_ADMIN_PASSWORD;
  if (!out || !password) {
    throw new Error(
      "Usage: PREVIEW_ADMIN_PASSWORD=… tsx scripts/preview-seed.ts <out.json>",
    );
  }
  const problems = previewPasswordProblems(password);
  if (problems.length > 0) {
    throw new Error(
      `PREVIEW_ADMIN_PASSWORD cannot sign in through the login form: ${problems.join("; ")}.`,
    );
  }
  const replSet = await MongoMemoryReplSet.create({
    replSet: { name: "rs0", count: 1, dbName: DB_NAME },
  });
  try {
    const databaseUrl = replSet.getUri(DB_NAME);
    const env = {
      ...process.env,
      DATABASE_URL: databaseUrl,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      BETTER_AUTH_URL: "http://127.0.0.1",
      NEXT_PUBLIC_APP_URL: "http://127.0.0.1",
      SHORT_LINK_BASE_URL: "http://127.0.0.1",
      STRIPE_API_KEY: "sk_test_preview_seed",
      SEED_ADMIN_EMAIL: PREVIEW_ADMIN_EMAIL,
      SEED_ADMIN_PASSWORD: password,
    };
    await run("pnpm", ["exec", "prisma", "db", "push", "--skip-generate"], env);
    await run("pnpm", ["script:create-payout-line-item-index"], env);
    await run("pnpm", ["script:create-payout-transfer-index"], env);
    await run("pnpm", ["exec", "tsx", "tests/setup/seed-admin.ts"], env);

    const client = await MongoClient.connect(databaseUrl);
    try {
      const seed = await exportDatabase(client.db(DB_NAME));
      await writeFile(out, BSON.EJSON.stringify(seed, { relaxed: false }));
      console.log(
        `Wrote the seed of ${Object.keys(seed).length} collections to ${out}`,
      );
    } finally {
      await client.close();
    }
  } finally {
    await replSet.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
