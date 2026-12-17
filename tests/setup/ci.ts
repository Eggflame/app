type Env = Record<string, string | undefined>;

/** GitHub Actions sets `CI=true`. Every tool asks this one helper. */
export const inCI = (env: Env = process.env) => env.CI === "true";
