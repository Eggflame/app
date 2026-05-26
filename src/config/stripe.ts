const STRIPE_PLATFORM_ACCOUNT_IDS = {
  test: "acct_1Sx5VFGzFOq7QAvF",
  live: "acct_1Sx5V8GqTKOoHWbv",
} as const;

export function stripeDashboardUrl(path: string): string {
  const isTestMode = process.env.NODE_ENV !== "production";
  const accountId = isTestMode
    ? STRIPE_PLATFORM_ACCOUNT_IDS.test
    : STRIPE_PLATFORM_ACCOUNT_IDS.live;
  const normalized = path.startsWith("/") ? path.slice(1) : path;
  const segments = [accountId, isTestMode ? "test" : "", normalized].filter(
    Boolean,
  );
  return `https://dashboard.stripe.com/${segments.join("/")}`;
}
