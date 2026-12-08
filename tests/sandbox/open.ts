import { spawnSync } from "node:child_process";
import { TIMEZONE_COOKIE_NAME } from "@/config/app";
import { READY_EXPRESSION, readDemo } from "./browser";
import { SANDBOX_APP_PORT } from "./env";
import { start } from "./lifecycle";

const USAGE = "usage: pnpm sandbox open <route> [--persona <name>]";

const parse = (args: string[]) => {
  const rest = [...args];
  let persona = "admin";
  const personaAt = rest.indexOf("--persona");
  if (personaAt !== -1) {
    const value = rest[personaAt + 1];
    if (!value) throw new Error(USAGE);
    persona = value;
    rest.splice(personaAt, 2);
  }
  const [route] = rest;
  if (!route?.startsWith("/") || rest.length !== 1) throw new Error(USAGE);
  return { route, persona };
};

export const open = async (args: string[]): Promise<string> => {
  const { route, persona } = parse(args);
  const which = spawnSync("agent-browser", ["--version"], { encoding: "utf8" });
  if (which.error) {
    throw new Error("agent-browser is not on PATH, install it first");
  }

  await start("build");
  const { baseUrl, personas } = await readDemo();
  const cookie = personas[persona]?.cookie;
  if (!cookie) throw new Error(`no persona "${persona}" in demo.json`);

  const session = ["--session", `sandbox-${SANDBOX_APP_PORT}`];
  const call = (...command: string[]) => {
    const result = spawnSync("agent-browser", [...command, ...session], {
      encoding: "utf8",
    });
    if (result.status !== 0) {
      throw new Error(
        `agent-browser ${command[0]} failed: ${(result.stderr || result.stdout).trim()}`,
      );
    }
    return result.stdout;
  };

  call("open", `${baseUrl}/login`);
  call(
    "cookies",
    "set",
    cookie.name,
    cookie.value,
    "--url",
    baseUrl,
    "--httpOnly",
    ...(cookie.name.startsWith("__Secure-") ? ["--secure"] : []),
  );
  call(
    "cookies",
    "set",
    TIMEZONE_COOKIE_NAME,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    "--url",
    baseUrl,
  );
  call("open", `${baseUrl}${route}`);
  call("wait", "--fn", READY_EXPRESSION);
  return call("snapshot", "-i");
};
