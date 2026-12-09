import { onTestFinished, vi } from "vitest";
import { logger } from "@/lib/logger";

const DEV_EMAIL_PROVIDER_LINE = "📧 Sending Email to:";

/** Records what the app logs during this test, without the dev email provider's recipient line and the `email` fields pino redacts. */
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
      .map((args) =>
        JSON.stringify(args, (key, value: unknown) =>
          key === "email" ? undefined : value,
        ),
      )
      .join("\n");
}
