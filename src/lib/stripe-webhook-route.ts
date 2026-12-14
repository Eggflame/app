export type WebhookRoute<H> =
  | { kind: "unusable" }
  | { kind: "unhandled"; type: string | undefined }
  | { kind: "handled"; type: string; handler: H };

/**
 * Picks the handler for a verified webhook payload. A payload that is not an
 * object with a string (or absent) `type` is unusable, and only a handler the
 * map itself holds counts, so `__proto__` or `constructor` stay unhandled.
 */
export function routeWebhookEvent<H>(
  handlers: Record<string, H>,
  event: unknown,
): WebhookRoute<H> {
  if (typeof event !== "object" || event === null || Array.isArray(event)) {
    return { kind: "unusable" };
  }
  const { type } = event as { type?: unknown };
  if (type === undefined) return { kind: "unhandled", type };
  if (typeof type !== "string") return { kind: "unusable" };
  if (!Object.hasOwn(handlers, type)) return { kind: "unhandled", type };
  return { kind: "handled", type, handler: handlers[type] };
}
