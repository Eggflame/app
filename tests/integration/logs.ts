import pino from "pino";
import { onTestFinished, vi } from "vitest";
import { logger, pinoOptions } from "@/lib/logger";

const DEV_EMAIL_PROVIDER_LINE = "📧 Sending Email to:";

/** Records what the app logs during this test as pino writes it, with the app's redaction, without the dev email provider's recipient line. */
export function captureLogs(): () => string {
  const spies = (["debug", "info", "warn", "error"] as const).map(
    (level) => [level, vi.spyOn(logger, level)] as const,
  );
  onTestFinished(() => {
    for (const [, spy] of spies) spy.mockRestore();
  });
  return () => {
    const lines: string[] = [];
    const written = pino(
      { ...pinoOptions, transport: undefined, level: "debug" },
      { write: (line: string) => lines.push(line) },
    );
    for (const [level, spy] of spies) {
      for (const args of spy.mock.calls) {
        const [first] = args;
        if (
          typeof first === "string" &&
          first.startsWith(DEV_EMAIL_PROVIDER_LINE)
        ) {
          continue;
        }
        (written[level] as (...a: unknown[]) => void)(...args);
      }
    }
    return lines.join("");
  };
}

/** Each logged record as pino writes it, for matching severity, message and fields together. */
export function logEntries(logged: () => string): Record<string, unknown>[] {
  return logged()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}
