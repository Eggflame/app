import { onTestFinished, vi } from "vitest";
import { logger } from "@/lib/logger";

const DEV_EMAIL_PROVIDER_LINE = "📧 Sending Email to:";

/** Records what the app logs during this test, without the dev email provider's recipient line. */
export function captureLogs(): () => string {
  const spies = (["debug", "info", "warn", "error"] as const).map((level) =>
    vi.spyOn(logger, level),
  );
  onTestFinished(() => {
    for (const spy of spies) spy.mockRestore();
  });
  return () =>
    spies
      .flatMap((spy) => spy.mock.calls)
      .filter(
        ([first]) =>
          !(
            typeof first === "string" &&
            first.startsWith(DEV_EMAIL_PROVIDER_LINE)
          ),
      )
      .map((args) => JSON.stringify(args))
      .join("\n");
}

/** Each logged call as its argument list, for matching fields and message together. */
export function logEntries(logged: () => string): unknown[][] {
  return logged()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as unknown[]);
}
