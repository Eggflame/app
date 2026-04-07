import { MongoMemoryReplSet } from "mongodb-memory-server";
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

const TEST_MONGO_PORT = 27018;
export const TEST_DATABASE_URL = `mongodb://127.0.0.1:${TEST_MONGO_PORT}/test?replicaSet=testset`;

export default async function globalSetup() {
  console.log("[global-setup] starting MongoMemoryReplSet...");
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
    instanceOpts: [{ port: TEST_MONGO_PORT }],
  });
  const uri = replSet.getUri("test");
  console.log(`[global-setup] ✅ MongoMemoryReplSet started: ${uri}`);

  // Set env vars for the seed script subprocess
  process.env.TEST_DATABASE_URL = TEST_DATABASE_URL;
  process.env.DATABASE_URL = TEST_DATABASE_URL;

  // Use process.cwd() — NOT __dirname which points to esbuild's temp dir
  const projectRoot = process.cwd();

  mkdirSync(path.join(projectRoot, "e2e", ".auth"), { recursive: true });

  const tsxBin = path.join(projectRoot, "node_modules", ".bin", "tsx");
  const seedScript = path.join(projectRoot, "e2e", "helpers", "seed.ts");

  console.log("[global-setup] running seed script...");
  execSync(`"${tsxBin}" "${seedScript}"`, {
    stdio: "inherit",
    cwd: projectRoot,
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      STRIPE_API_KEY: "sk_test_fake",
      STRIPE_MOCK: "true",
      BETTER_AUTH_URL: "http://localhost:3001",
    },
  });
  console.log("[global-setup] ✅ seed complete, starting webServer next...");

  // Return teardown function to stop MongoDB after all tests
  return async () => {
    await replSet.stop();
    console.log("[global-setup] 🧹 Cleaned up Mongo resources.");
  };
}
