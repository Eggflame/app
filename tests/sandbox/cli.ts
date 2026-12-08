import { readFile } from "node:fs/promises";
import { touchActivity } from "./activity";
import { runningDemo, start, stop } from "./lifecycle";
import { open } from "./open";
import { DEMO_FILE } from "./paths";
import { seedScenario } from "./process";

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
  start: (args) => start(args.includes("--dev") ? "dev" : "build"),
  stop,
  status,
  reset,
  open,
};

const [name, ...args] = process.argv.slice(2);
const command = name ? commands[name] : undefined;

if (!command) {
  console.error(
    "usage: pnpm sandbox <start [--dev]|stop|status|reset [scenario]|open <route> [--persona <name>]>",
  );
  process.exit(1);
}

command(args)
  .then((output) => console.log(output.trimEnd()))
  .catch((error: unknown) => {
    console.error(
      `[sandbox] ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
