import "dotenv/config";
import { execSync } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const STRIPE_MOCK_PORT = 12111;

async function waitForStripeMock() {
  console.log("Waiting for stripe-mock service...");
  for (let i = 0; i < 20; i++) {
    try {
      execSync(`curl -s http://localhost:${STRIPE_MOCK_PORT}/v1/products`, {
        stdio: "ignore",
      });
      console.log("✅ stripe-mock is ready.");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("❌ stripe-mock service timed out.");
}

async function main() {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const uri = replSet.getUri("test");
  console.log(`✅ MongoMemoryReplSet started: ${uri}`);

  await waitForStripeMock();

  const args = process.argv.slice(2).join(" ");
  const command = `pnpm exec playwright test ${args}`.trim();

  try {
    console.log(`🚀 Running: ${command}`);
    execSync(command, {
      stdio: "inherit",
      env: {
        ...process.env,
        TEST_DATABASE_URL: uri,
        STRIPE_API_KEY: "sk_test_fake",
        STRIPE_MOCK_URL: `http://localhost:${STRIPE_MOCK_PORT}`,
        MONGOMS_PREFER_GLOBAL_PATH: process.env.CI ? "true" : "false",
      },
    });
  } finally {
    await replSet.stop();
    console.log("🧹 Cleaned up Mongo resources.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
