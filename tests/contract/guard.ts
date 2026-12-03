export const CONTRACT_KEY_VARIABLE = "STRIPE_CONTRACT_SECRET_KEY";

const APP_KEY_VARIABLES = ["STRIPE_SECRET_KEY", "STRIPE_API_KEY"] as const;

export function readContractKey(
  env: Record<string, string | undefined> = process.env,
): string {
  const key = env[CONTRACT_KEY_VARIABLE]?.trim();

  if (!key) {
    throw new Error(
      `${CONTRACT_KEY_VARIABLE} is not set. Create a separate Stripe sandbox, copy its secret key (sk_test_...) into ${CONTRACT_KEY_VARIABLE}, and run pnpm test:contract again.`,
    );
  }

  if (!key.startsWith("sk_test_")) {
    throw new Error(
      `${CONTRACT_KEY_VARIABLE} must start with sk_test_. Contract tests never run against a live key or a restricted key.`,
    );
  }

  for (const name of APP_KEY_VARIABLES) {
    if (env[name]?.trim() === key) {
      throw new Error(
        `${CONTRACT_KEY_VARIABLE} equals ${name}. Use a dedicated Stripe sandbox, not the account the dev app uses.`,
      );
    }
  }

  return key;
}
