import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Stateless, signed token for the stable creator onboarding link.
 *
 * The token is a self-contained `<payload>.<signature>` string:
 * - `payload` is base64url-encoded JSON `{ creatorId, exp }` (`exp` is an
 *   epoch-millis expiry).
 * - `signature` is an HMAC-SHA256 of the payload string, keyed by
 *   `BETTER_AUTH_SECRET`.
 *
 * No database column or collection backs this — verification is purely
 * recomputing the signature and checking `exp`. This is a deliberately
 * disposable bridge mechanism (see docs/features/payouts.md): once creators
 * have authenticated dashboards, this module is deleted as pure code.
 */

const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // ~30 days

type Payload = {
  creatorId: string;
  exp: number;
};

export type VerifyResult =
  | { ok: true; creatorId: string }
  | { ok: false; reason: "invalid" | "expired" };

function getSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is not configured");
  }
  return secret;
}

function sign(payloadPart: string): string {
  return createHmac("sha256", getSecret())
    .update(payloadPart)
    .digest("base64url");
}

export function signOnboardingToken(
  creatorId: string,
  opts: { ttlMs?: number; now?: number } = {},
): string {
  const now = opts.now ?? Date.now();
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const payload: Payload = { creatorId, exp: now + ttlMs };
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString(
    "base64url",
  );
  return `${payloadPart}.${sign(payloadPart)}`;
}

export function verifyOnboardingToken(
  token: string,
  opts: { now?: number } = {},
): VerifyResult {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return { ok: false, reason: "invalid" };
  }
  const [payloadPart, signaturePart] = parts;
  if (!payloadPart || !signaturePart) {
    return { ok: false, reason: "invalid" };
  }

  const expected = sign(payloadPart);
  if (!timingSafeEqualString(signaturePart, expected)) {
    return { ok: false, reason: "invalid" };
  }

  const payload = decodePayload(payloadPart);
  if (!payload) {
    return { ok: false, reason: "invalid" };
  }

  const now = opts.now ?? Date.now();
  if (now >= payload.exp) {
    return { ok: false, reason: "expired" };
  }

  return { ok: true, creatorId: payload.creatorId };
}

function decodePayload(payloadPart: string): Payload | null {
  try {
    const json = Buffer.from(payloadPart, "base64url").toString("utf8");
    const parsed = JSON.parse(json) as unknown;
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "creatorId" in parsed &&
      "exp" in parsed &&
      typeof (parsed as Payload).creatorId === "string" &&
      typeof (parsed as Payload).exp === "number"
    ) {
      return parsed as Payload;
    }
    return null;
  } catch {
    return null;
  }
}

/** Constant-time string comparison that never throws on length mismatch. */
function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
