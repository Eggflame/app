export type Observation = { [field: string]: unknown };

/** What one scenario saw, step by step, in the order the steps ran. */
export type ScenarioResult = { [step: string]: Observation };

export type Results = { [scenario: string]: ScenarioResult };

const STRIPE_ID =
  /\b(acct|ch|py|tr|trr|in|ii|il|cus|txn|pi|inpay|pm|req|clock|txr|po|re|evt|src|seti|cn|card|ba|tok|prod|price)_[A-Za-z0-9]+\b/g;
const REQUEST_PREFIX = /^\[req_\w+\]\s*/;

/**
 * Replaces every Stripe id with `<prefix#n>`, numbered by first appearance in
 * the scenario, and drops the request id Stripe puts in front of an error
 * message. Two backends that create the same objects in the same order then
 * read the same, and no real id reaches the recorded file.
 */
export function normalize(result: ScenarioResult): ScenarioResult {
  const seen = new Map<string, string>();
  const counts = new Map<string, number>();

  const rename = (id: string, prefix: string) => {
    const known = seen.get(id);
    if (known) return known;
    const n = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, n);
    const name = `<${prefix}#${n}>`;
    seen.set(id, name);
    return name;
  };

  const walk = (value: unknown): unknown => {
    if (typeof value === "string") {
      return value
        .replace(REQUEST_PREFIX, "")
        .replace(STRIPE_ID, (id, prefix: string) => rename(id, prefix));
    }
    if (Array.isArray(value)) return value.map(walk);
    if (typeof value === "object" && value !== null) {
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, walk(entry)]),
      );
    }
    return value;
  };

  return walk(result) as ScenarioResult;
}

const LEFTOVER_SECRET =
  /\b[a-z]{2,8}_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{8,}\b|\b(?:sk|rk|pk|whsec)_\w+|@/;

/** Throws when a normalized result still holds what looks like a Stripe id, a key or an email address. */
export function assertScrubbed(value: unknown): void {
  const found = JSON.stringify(value).match(LEFTOVER_SECRET);
  if (found) {
    throw new Error(
      `Not writing results that still hold "${found[0]}". Add its prefix to STRIPE_ID in compare.ts.`,
    );
  }
}

function describeValue(value: unknown): string {
  return value === undefined ? "nothing" : JSON.stringify(value);
}

type Labels = { expected: string; actual: string };

function diffValue(
  expected: unknown,
  actual: unknown,
  path: string,
  labels: Labels,
  out: string[],
): void {
  const bothObjects =
    typeof expected === "object" &&
    expected !== null &&
    typeof actual === "object" &&
    actual !== null &&
    Array.isArray(expected) === Array.isArray(actual);

  if (!bothObjects) {
    if (JSON.stringify(expected) !== JSON.stringify(actual)) {
      out.push(
        `${path}: ${labels.expected} ${describeValue(expected)}, ${labels.actual} ${describeValue(actual)}`,
      );
    }
    return;
  }

  const keys = new Set([
    ...Object.keys(expected as object),
    ...Object.keys(actual as object),
  ]);
  for (const key of keys) {
    diffValue(
      (expected as Record<string, unknown>)[key],
      (actual as Record<string, unknown>)[key],
      `${path}.${key}`,
      labels,
      out,
    );
  }
}

/**
 * One line per field that differs, each naming the scenario, the step and the
 * field, for example `transfer above the charge › replay.error.code: expected
 * null, got "resource_missing"`. Empty when the results agree.
 */
export function diffResults(
  expected: Results,
  actual: Results,
  labels: Labels = {
    expected: "expected",
    actual: "got",
  },
): string[] {
  const out: string[] = [];
  const scenarios = new Set([...Object.keys(expected), ...Object.keys(actual)]);

  for (const scenario of scenarios) {
    const want = expected[scenario];
    const got = actual[scenario];
    if (!want || !got) {
      out.push(
        `${scenario}: ${want ? `no result from ${labels.actual}` : `no result in ${labels.expected}`}`,
      );
      continue;
    }

    const steps = new Set([...Object.keys(want), ...Object.keys(got)]);
    for (const step of steps) {
      const lines: string[] = [];
      diffValue(want[step], got[step], step, labels, lines);
      out.push(...lines.map((line) => `${scenario} › ${line}`));
    }
  }

  return out;
}
