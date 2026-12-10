import pino from "pino";

const ERROR_KEYS = ["err", "error"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_IN_TEXT =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;

function maskEmail(value: string): string {
  const [local, domain] = value.split("@");
  if (local.length <= 2) return `${local}****@${domain}`;
  return `${local[0]}****${local[local.length - 1]}@${domain}`;
}

function maskEmailsInText(text: string): string {
  return text.replace(EMAIL_IN_TEXT, maskEmail);
}

function maskEmailsDeep(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") return maskEmailsInText(value);
  if (typeof value !== "object" || value === null || seen.has(value))
    return value;
  seen.add(value);
  if (Array.isArray(value))
    return value.map((item) => maskEmailsDeep(item, seen));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      maskEmailsDeep(item, seen),
    ]),
  );
}

function serializeError(value: unknown): unknown {
  const serialized = pino.stdSerializers.err(value as Error);
  return value instanceof Error ? maskEmailsDeep(serialized) : serialized;
}

function errorReportingFields(mergeObject: object, level: number) {
  if (level < pino.levels.values.error) return {};
  for (const key of ERROR_KEYS) {
    const value =
      key in mergeObject ? Reflect.get(mergeObject, key) : undefined;
    if (value instanceof Error && value.stack)
      return { stack_trace: maskEmailsInText(value.stack) };
  }
  return {};
}

export const pinoOptions: pino.LoggerOptions = {
  level: process.env.LOG_LEVEL || "info",
  // 1. Remove unnecessary noisy properties like "pid" and "hostname"
  base: undefined,

  // 2. Output ISO time instead of Epoch milliseconds
  timestamp: pino.stdTimeFunctions.isoTime,
  // 3. Format the log level string so it outputs "severity":"INFO" for Google Cloud Logging
  messageKey: "message",
  serializers: { err: serializeError, error: serializeError },
  formatters: {
    level: (label) => ({ severity: label.toUpperCase() }),
  },
  mixin: errorReportingFields,

  transport:
    typeof window === "undefined" && process.env.NODE_ENV !== "production"
      ? {
          target: "pino-pretty",
          options: {
            colorize: true,
          },
        }
      : undefined,
  browser: {
    asObject: true,
  },
  redact: {
    paths: ["email", "user.email", "*.email"],
    censor: (value: unknown) => {
      if (typeof value !== "string" || !EMAIL.test(value)) return value;
      return maskEmail(value);
    },
  },
};

export const logger = pino(pinoOptions);
