import { type ChildProcess, execSync, spawn } from "node:child_process";
import path from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const STRIPE_MOCK_PORT = 12111;

function resolveStripeMockBin(): string {
  try {
    return execSync("which stripe-mock", { encoding: "utf-8" }).trim();
  } catch {
    // Fall back to GOPATH/bin or ~/go/bin
    const gopath =
      process.env.GOPATH ||
      execSync("go env GOPATH", { encoding: "utf-8" }).trim();
    return path.join(gopath, "bin", "stripe-mock");
  }
}

function isPortListening(port: number): boolean {
  try {
    execSync(`curl -s http://localhost:${port}`, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function startStripeMock(): Promise<ChildProcess | null> {
  if (isPortListening(STRIPE_MOCK_PORT)) {
    console.log(`stripe-mock already running on port ${STRIPE_MOCK_PORT}`);
    return null;
  }

  const bin = resolveStripeMockBin();
  const proc = spawn(bin, ["-port", String(STRIPE_MOCK_PORT)], {
    stdio: "ignore",
  });

  for (let i = 0; i < 30; i++) {
    if (isPortListening(STRIPE_MOCK_PORT)) {
      console.log(`stripe-mock started on port ${STRIPE_MOCK_PORT}`);
      return proc;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("stripe-mock failed to start within 15s");
}

async function main() {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const uri = replSet.getUri("test");
  console.log(`MongoMemoryReplSet started: ${uri}`);

  const stripeMockProc = await startStripeMock();

  const args = process.argv.slice(2).join(" ");
  const command = `pnpm exec playwright test ${args}`.trim();

  try {
    execSync(command, {
      stdio: "inherit",
      env: {
        ...process.env,
        TEST_DATABASE_URL: uri,
        STRIPE_API_KEY: "sk_test_fake",
        STRIPE_MOCK_URL: `http://localhost:${STRIPE_MOCK_PORT}`,
      },
    });
  } finally {
    stripeMockProc?.kill();
    await replSet.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
