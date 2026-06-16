/**
 * Tiny in-memory, per-process fixed-window rate limiter.
 *
 * Cheap insurance for public, unauthenticated endpoints (currently the
 * just-in-time Stripe onboarding-link mint). Because there is no Redis or
 * shared store configured, the limit is per-instance rather than global —
 * acceptable given tiny creator volume, to be revisited if deployed
 * multi-instance.
 */

type Window = { count: number; resetAt: number };

const windows = new Map<string, Window>();

/**
 * Records a hit against `key` and returns whether it is allowed under the
 * given limit/window. Fixed window: the count resets `windowMs` after the
 * first hit in a window.
 */
export function rateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
  now: number = Date.now(),
): { allowed: boolean } {
  const existing = windows.get(key);

  if (!existing || now >= existing.resetAt) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  existing.count += 1;
  return { allowed: existing.count <= limit };
}
