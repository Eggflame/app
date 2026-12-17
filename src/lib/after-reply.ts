import { after } from "next/server";
import { logger } from "@/lib/logger";

/**
 * Runs `work` after the response is sent. Stripe does not see a failure here,
 * so the work must be safe to lose: it is logged, and a later trigger repeats it.
 */
export function afterReply(task: string, work: () => Promise<void>): void {
  after(async () => {
    try {
      await work();
    } catch (err) {
      logger.error({ err, task }, "Work after the reply failed");
    }
  });
}
