import { logger } from "@/lib/logger";
import { ActionError } from "@/lib/safe-action";

/**
 * Duck-types a Stripe SDK error. Avoids `instanceof Stripe.errors.StripeError`
 * because Next.js can load the `stripe` module twice across server boundaries,
 * making instanceof return false even for a genuine Stripe error. Structural
 * checks on `type`/`code`/`requestId` are stable across bundles.
 */
export function isStripeError(e: unknown): e is {
  type: string;
  code?: string;
  requestId?: string;
  message?: string;
  statusCode?: number;
  headers?: Record<string, string | undefined>;
} {
  return (
    typeof e === "object" &&
    e !== null &&
    "type" in e &&
    typeof (e as { type: unknown }).type === "string" &&
    (e as { type: string }).type.startsWith("Stripe")
  );
}

/** Returns the Stripe `requestId` for a Stripe SDK error, otherwise a fresh UUID. Safe to surface to admins for support. */
export function stripeRequestRef(e: unknown): string {
  if (isStripeError(e) && e.requestId) {
    return e.requestId;
  }
  return crypto.randomUUID();
}

/**
 * Maps known Stripe error codes to admin-actionable copy, or null if unmapped.
 * Add new mappings as we hit them in production, not speculatively.
 */
export function describeStripeFailure(e: unknown): string | null {
  if (isStripeError(e) && e.type === "StripeInvalidRequestError") {
    switch (e.code) {
      case "country_unsupported":
        return "Stripe does not support the selected country for connected accounts.";
      case "email_invalid":
        return "Stripe rejected the email address.";
      case "parameter_missing":
        return "Required information for Stripe is missing. Check the inputs and try again.";
      case "tax_id_invalid":
        return "Stripe rejected the tax ID. Check the format for the selected country.";
      case "tax_id_already_exists":
        return "A tax ID is already registered against this customer in Stripe.";
      case "address_invalid":
        return "Stripe rejected the billing address.";
    }
  }
  return null;
}

/**
 * Builds the admin-facing message for a failed Stripe call: mapped copy when available,
 * otherwise a support-reference fallback. Returns the `ref` too so callers can log it for
 * correlation (the ref is stable for Stripe errors but a fresh UUID otherwise, so it must
 * be computed once and shared between the log line and the message).
 * `failurePrefix` precedes both forms, e.g. `"Stripe Transfer creation failed"`.
 * Pass `mapped` explicitly when the call site has more specific copy; omit to fall back to `describeStripeFailure(e)`.
 */
export function describeStripeFailureOrRef(
  e: unknown,
  failurePrefix: string,
  mapped?: string | null,
): { ref: string; message: string } {
  const ref = stripeRequestRef(e);
  const resolved = mapped === undefined ? describeStripeFailure(e) : mapped;
  const message = resolved
    ? `${failurePrefix}: ${resolved}`
    : `${failurePrefix}. Contact support with reference ${ref}.`;
  return { ref, message };
}

/**
 * Throws an admin-actionable ActionError for a failed step. Logs full detail under `ref` for support correlation; admin sees mapped copy or a generic reference message, never raw SDK prose.
 * Pass `mapped` explicitly when the call site has more specific copy; omit to fall back to `describeStripeFailure(error)`.
 */
export function failStep(
  step: string,
  e: unknown,
  context: Record<string, unknown>,
  mapped?: string | null,
): never {
  const { ref, message } = describeStripeFailureOrRef(
    e,
    `${step} failed`,
    mapped,
  );
  logger.error({ error: e, ref, step, ...context }, `${step} failed`);
  throw new ActionError(message);
}
