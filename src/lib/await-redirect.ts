import { isNavigationError } from "next-safe-action";

export type RedirectOutcome<Result> =
  | { redirected: true }
  | { redirected: false; result: Result };

export async function awaitRedirect<Result>(
  pending: Promise<Result>,
): Promise<RedirectOutcome<Result>> {
  try {
    return { redirected: false, result: await pending };
  } catch (error) {
    if (isNavigationError(error)) return { redirected: true };
    throw error;
  }
}
