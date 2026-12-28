import { spawn } from "node:child_process";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import type { TestProject } from "vitest/node";
import { sandboxEnv } from "../setup/sandbox";

export const TEMPLATE_DB = "integration_template";

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

const run = (args: string[], env: Record<string, string>) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn("pnpm", args, {
      env: { ...process.env, ...env },
      stdio: ["ignore", "ignore", "inherit"],
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`pnpm ${args.join(" ")} failed with ${code}`)),
    );
  });

export default async function setup(project: TestProject) {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { name: "rs0", count: 1 },
  });
  const uri = replSet.getUri();
  const databaseUrl = templateUrl(uri);
  const env = { DATABASE_URL: databaseUrl, DOTENV_CONFIG_PATH: "/dev/null" };

  await run(["exec", "prisma", "db", "push", "--skip-generate"], env);
  await Promise.all([
    run(["script:create-payout-line-item-index"], env),
    run(["script:create-payout-transfer-index"], env),
    run(["exec", "tsx", "tests/setup/seed-admin.ts"], {
      ...sandboxEnv,
      ...env,
      LOG_LEVEL: "silent",
    }),
  ]);

  project.provide("mongoUri", uri);
  return async () => {
    await replSet.stop();
  };
}

export function templateUrl(uri: string): string {
  return databaseUrlFor(uri, TEMPLATE_DB);
}

export function databaseUrlFor(uri: string, dbName: string): string {
  const url = new URL(uri);
  url.pathname = `/${dbName}`;
  return url.toString();
}
