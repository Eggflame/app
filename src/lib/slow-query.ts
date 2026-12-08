export const SLOW_QUERY_MS = 500;

type QueryEvent = { query: string; duration: number };

/** Fields to log for a database command slower than SLOW_QUERY_MS, or null. The query text is left out because it can hold personal data. */
export function slowQueryFields(event: QueryEvent) {
  if (event.duration < SLOW_QUERY_MS) return null;
  const match = /^db\.([\w$-]+)\.(\w+)\(/.exec(event.query);
  return {
    collection: match?.[1] ?? null,
    command: match?.[2] ?? null,
    durationMs: Math.round(event.duration),
  };
}
