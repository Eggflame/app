import { execSync } from "node:child_process";
import path from "node:path";

export default async function globalTeardown() {
  const projectRoot = process.cwd();
  const tsxBin = path.join(projectRoot, "node_modules", ".bin", "tsx");
  const cleanupScript = path.join(projectRoot, "e2e", "helpers", "cleanup.ts");

  execSync(`"${tsxBin}" "${cleanupScript}"`, {
    stdio: "inherit",
    cwd: projectRoot,
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
  });
}
