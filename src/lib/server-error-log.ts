import { format } from "node:util";
import type { Instrumentation } from "next";
import { logger } from "@/lib/logger";

const reported = new WeakSet<object>();
let forwarding = false;

export const logRequestError: Instrumentation.onRequestError = (
  error,
  request,
  context,
) => {
  if (typeof error === "object" && error !== null) reported.add(error);
  const err = error instanceof Error ? error : new Error(String(error));
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String(error.digest)
      : undefined;

  logger.error(
    {
      err,
      digest,
      path: request.path,
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
    },
    err.message,
  );
};

function guarded(write: () => void) {
  if (forwarding) return;
  forwarding = true;
  try {
    write();
  } finally {
    forwarding = false;
  }
}

function forward(level: "error" | "warn", args: unknown[]) {
  const err = args.find((arg) => arg instanceof Error);
  if (!err) {
    guarded(() => logger[level](format(...args)));
    return;
  }
  const rest = args.filter((arg) => arg !== err);
  const message = rest.length
    ? `${format(...rest)} ${err.message}`
    : err.message;
  // Next.js prints a request error just before it calls onRequestError, so wait a tick and skip errors that hook already logged.
  setImmediate(() => {
    if (!reported.has(err)) guarded(() => logger[level]({ err }, message));
  });
}

export function routeConsoleToLogger() {
  console.error = (...args: unknown[]) => forward("error", args);
  console.warn = (...args: unknown[]) => forward("warn", args);
}
