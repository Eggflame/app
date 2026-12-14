const RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000];
const MAX_RETRY_DELAY_MS = 30_000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms).unref());

function describe(error: unknown): string {
  return error instanceof Error
    ? `${error.name}: ${error.message}`
    : String(error);
}

export async function connectWithRetry(
  connect: () => Promise<unknown>,
  {
    stopped = () => false,
    wait = sleep,
  }: { stopped?: () => boolean; wait?: (ms: number) => Promise<void> } = {},
): Promise<void> {
  for (let attempt = 0; !stopped(); attempt++) {
    try {
      await connect();
      console.log("[redirect] database connected");
      return;
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt] ?? MAX_RETRY_DELAY_MS;
      console.log(
        `[redirect] database unreachable (${describe(error)}), retrying in ${delay} ms`,
      );
      await wait(delay);
    }
  }
}
