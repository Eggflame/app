import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

export default async function globalSetup() {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error(
      "TEST_DATABASE_URL environment variable is required for E2E tests",
    );
  }

  // Use process.cwd() — NOT __dirname which points to esbuild's temp dir
  const projectRoot = process.cwd();

  mkdirSync(path.join(projectRoot, "e2e", ".auth"), { recursive: true });

  const tsxBin = path.join(projectRoot, "node_modules", ".bin", "tsx");
  const seedScript = path.join(projectRoot, "e2e", "helpers", "seed.ts");

  execSync(`"${tsxBin}" "${seedScript}"`, {
    stdio: "inherit",
    cwd: projectRoot,
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
  });
}
