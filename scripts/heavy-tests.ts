import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";

const COMMANDS = {
  integration: {
    argv: ["vitest", "run", "--config", "vitest.integration.config.ts"],
    path: /^tests\/integration\//,
  },
  e2e: { argv: ["playwright", "test"], path: /^tests\/(e2e|api)\// },
  "e2e:ui": {
    argv: ["playwright", "test", "--ui"],
    path: /^tests\/(e2e|api)\//,
  },
} as const;

type Heavy = keyof typeof COMMANDS;

export const isAgentShell = (env: Record<string, string | undefined>) =>
  !env.CI && Boolean(env.AI_AGENT || env.CLAUDECODE);

export const refusal = (suite: Heavy, args: string[]) => {
  const files = args
    .map((arg) => arg.replace(/:\d+$/, ""))
    .filter((arg) => COMMANDS[suite].path.test(arg));
  const ci = suite === "integration" ? "integration" : "e2e";
  const command = ["pnpm test:ci", ci, ...new Set(files)].join(" ");
  return `pnpm test:${suite} starts MongoDB, servers and browsers on a machine that many agents share. Run it in CI instead:\n\n  ${command}\n\nPush first: it tests the pushed HEAD. See docs/engineering/testing.md, "Agents run the heavy tiers in CI".`;
};

const main = () => {
  const [suite, ...args] = process.argv.slice(2);
  if (!(suite in COMMANDS)) {
    console.error(`Unknown suite "${suite}".`);
    process.exit(2);
  }
  if (isAgentShell(process.env)) {
    console.error(refusal(suite as Heavy, args));
    process.exit(1);
  }
  const [bin, ...rest] = COMMANDS[suite as Heavy].argv;
  const result = spawnSync("pnpm", ["exec", bin, ...rest, ...args], {
    stdio: "inherit",
  });
  process.exit(result.status ?? 1);
};

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(import.meta.filename)
)
  main();
