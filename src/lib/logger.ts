import pino from "pino";

function errorReportingFields(mergeObject: object, level: number) {
  if (level < pino.levels.values.error) return {};
  const err = "err" in mergeObject ? mergeObject.err : undefined;
  return err instanceof Error && err.stack ? { stack_trace: err.stack } : {};
}

export const pinoOptions: pino.LoggerOptions = {
  level: process.env.LOG_LEVEL || "info",
  // 1. Remove unnecessary noisy properties like "pid" and "hostname"
  base: undefined,

  // 2. Output ISO time instead of Epoch milliseconds
  timestamp: pino.stdTimeFunctions.isoTime,
  // 3. Format the log level string so it outputs "severity":"INFO" for Google Cloud Logging
  messageKey: "message",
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
      if (typeof value !== "string") return value;
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(value)) return value;

      const [local, domain] = value.split("@");
      if (local.length <= 2) {
        return `${local}****@${domain}`;
      }
      return `${local[0]}****${local[local.length - 1]}@${domain}`;
    },
  },
};

export const logger = pino(pinoOptions);
