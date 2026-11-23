import { format } from "node:util";
import type { Instrumentation } from "next";
import { logger } from "@/lib/logger";

type Level = "error" | "warn";
type ConsoleMethod = (...args: unknown[]) => void;

const reported = new WeakSet<Error>();
const pending = new Set<() => void>();
const original: Record<Level, ConsoleMethod> = {
  error: console.error,
  warn: console.warn,
};
let forwarding = false;
let exitHooked = false;

export const logRequestError: Instrumentation.onRequestError = (
  error,
  request,
  context,
) => {
  const err = error instanceof Error ? error : new Error(String(error));
  reported.add(err);
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String(error.digest)
      : undefined;

  logger.error(
    {
      err,
      digest,
      path: request.path.split("?", 1)[0],
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
    },
    err.message,
  );
};

function write(level: Level, args: unknown[], log: () => void) {
  if (forwarding) {
    original[level](...args);
    return;
  }
  forwarding = true;
  try {
    log();
  } catch {
    original[level](...args);
  } finally {
    forwarding = false;
  }
}

function forward(level: Level, args: unknown[]) {
  if (forwarding) {
    original[level](...args);
    return;
  }
  const err = args.find((arg): arg is Error => arg instanceof Error);
  if (!err) {
    write(level, args, () => logger[level](format(...args)));
    return;
  }
  const rest = args.filter((arg) => arg !== err);
  const message = rest.length
    ? `${format(...rest)} ${err.message}`
    : err.message;
  const log = () => write(level, args, () => logger[level]({ err }, message));
  if (level === "warn") {
    log();
    return;
  }
  // Next.js prints a request error just before it calls onRequestError, so wait a tick and skip errors that hook already logged.
  const flush = () => {
    if (!pending.delete(flush)) return;
    if (!reported.has(err)) log();
  };
  pending.add(flush);
  setImmediate(flush);
}

export function flushPendingConsoleErrors() {
  for (const flush of pending) flush();
}

const patched: Record<Level, ConsoleMethod> = {
  error: (...args) => forward("error", args),
  warn: (...args) => forward("warn", args),
};

export function routeConsoleToLogger() {
  if (console.error === patched.error) return;
  original.error = console.error;
  original.warn = console.warn;
  console.error = patched.error;
  console.warn = patched.warn;
  if (!exitHooked) {
    process.on("exit", flushPendingConsoleErrors);
    exitHooked = true;
  }
}
