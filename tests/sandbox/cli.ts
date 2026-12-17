import { readFile } from "node:fs/promises";
import { touchActivity } from "./activity";
import { keysEnv } from "./env";
import { flow } from "./flow";
import { e2eRunPid, runningDemo, start, stop } from "./lifecycle";
import { open } from "./open";
import { DEMO_FILE } from "./paths";
import { seedScenario } from "./process";
import { shots } from "./shots";

const USAGE = `usage: pnpm sandbox <command>
  shots <route>... [--persona admin|brand|creator] [--out <dir>] [--record] [--stop]
  flow <file> [--persona admin|brand|creator] [--phone] [--dark] [--out <dir>]
  open <route> [--persona admin|brand|creator]
  reset [scenario]
  start [--dev] [--keys]
  stop
  status`;

const status = async () => {
  const demo = await runningDemo();
  if (demo) return demo;
  process.exitCode = 1;
  return "not running";
};

const reset = async ([scenario = "default"]: string[]) => {
  if (!(await runningDemo())) {
    throw new Error("the sandbox is not running, run `pnpm sandbox start`");
  }
  await touchActivity();
  await seedScenario(scenario);
  return readFile(DEMO_FILE, "utf8");
};

const commands: Record<string, (args: string[]) => Promise<string>> = {
  shots,
  flow,
  open,
  reset,
  start: (args) => {
    const keys = args.includes("--keys");
    if (keys) keysEnv();
    return start(args.includes("--dev") ? "dev" : "build", keys);
  },
  stop: async () => {
    const run = await e2eRunPid();
    if (run) {
      throw new Error(`the e2e run with pid ${run} uses the sandbox`);
    }
    return stop();
  },
  status,
};

const [name, ...args] = process.argv.slice(2);
const command = name ? commands[name] : undefined;

if (!command) {
  console.error(USAGE);
  process.exit(1);
}

command(args)
  .then((output) => {
    if (output) console.log(output.trimEnd());
  })
  .catch((error: unknown) => {
    console.error(
      `[sandbox] ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
