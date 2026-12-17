import { type ChildProcess, spawn } from "node:child_process";
import path from "node:path";
import { BUILD_DIST_DIR, ROOT_DIR } from "./paths";
import { run, waitUntilAnswers } from "./process";

const REDIRECT_SERVICE_DIR = "services/redirect";

export const NEXT_BIN = path.join(ROOT_DIR, "node_modules/.bin/next");

type Env = NodeJS.ProcessEnv;

/** The schema push and the two payout indexes the schema cannot express. */
export const prepareDatabase = async (env: Env) => {
  const options = { cwd: ROOT_DIR, env };
  await run(
    "pnpm",
    ["exec", "prisma", "db", "push", "--skip-generate"],
    options,
  );
  await run("pnpm", ["script:create-payout-line-item-index"], options);
  await run("pnpm", ["script:create-payout-transfer-index"], options);
};

// A full install, not --prod: the sandbox shares the working tree with local
// development, and a prod-only install would prune the service's dev deps
// and break `pnpm test` in services/redirect until the next install.
export const installRedirect = (env: Env) =>
  run("pnpm", ["install", "--frozen-lockfile"], {
    cwd: path.join(ROOT_DIR, REDIRECT_SERVICE_DIR),
    env,
  });

export const startRedirect = async (
  env: Env,
  target: { databaseUrl: string; dbName: string; port: number },
) => {
  const child = spawn(
    "node",
    ["--experimental-strip-types", `${REDIRECT_SERVICE_DIR}/src/server.ts`],
    {
      cwd: ROOT_DIR,
      env: {
        ...env,
        MONGODB_URL: target.databaseUrl,
        MONGODB_DB: target.dbName,
        PORT: String(target.port),
      },
      stdio: "inherit",
    },
  );
  return {
    child,
    ready: waitUntilAnswers(`http://127.0.0.1:${target.port}/health`, 15_000),
  };
};

export const containerName = (port: number) =>
  `eggflame-app-${process.pid}-${port}`;

/**
 * `next start` on the sandbox build, or with `image` a container of that app
 * image on the host network, as CI tests the image it deploys.
 */
export const startApp = (
  appEnv: Record<string, string>,
  { image }: { image?: string } = {},
): ChildProcess =>
  image
    ? spawn(
        "docker",
        [
          "run",
          "--rm",
          "--init",
          "--network=host",
          `--name=${containerName(Number(appEnv.PORT))}`,
          ...Object.entries(appEnv).flatMap(([key, value]) => [
            "-e",
            `${key}=${value}`,
          ]),
          image,
        ],
        { stdio: "inherit" },
      )
    : spawn(NEXT_BIN, ["start", "-p", appEnv.PORT], {
        cwd: ROOT_DIR,
        env: {
          ...process.env,
          ...appEnv,
          NEXT_DIST_DIR: BUILD_DIST_DIR,
          NEXT_TELEMETRY_DISABLED: "1",
        },
        stdio: "inherit",
      });
