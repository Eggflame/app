import { logger } from "@/lib/logger";
import { ActionError } from "@/lib/safe-action";

/**
 * Duck-types a Stripe SDK error. We deliberately avoid
 * `instanceof Stripe.errors.StripeError` because Next.js can load the
 * `stripe` module twice across server boundaries — the constructor
 * reference in this file ends up different from the one the throwing
 * code was bundled against, and `instanceof` returns false even for a
 * genuine Stripe error.
 *
 * The SDK sets `type` to the constructor name (e.g.
 * "StripeInvalidRequestError") and exposes `code` and `requestId` as
 * own properties, so structural checks are stable across bundles.
 */
function isStripeError(e: unknown): e is {
  type: string;
  code?: string;
  requestId?: string;
  message?: string;
} {
  return (
    typeof e === "object" &&
    e !== null &&
    "type" in e &&
    typeof (e as { type: unknown }).type === "string" &&
    (e as { type: string }).type.startsWith("Stripe")
  );
}

/**
 * Returns the Stripe `requestId` when the error is a Stripe SDK error,
 * otherwise a fresh UUID. The returned id is safe to surface to admins
 * so they can quote it to support.
 */
export function stripeRequestRef(e: unknown): string {
  if (isStripeError(e) && e.requestId) {
    return e.requestId;
  }
  return crypto.randomUUID();
}

/**
 * Maps known Stripe error codes to admin-actionable copy. Returns
 * `null` for anything we have not explicitly modelled — caller falls
 * back to a generic "contact support with reference <requestId>"
 * message so the admin never sees raw SDK prose.
 *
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
 * Wraps a step in an admin-actionable error. Logs the full detail
 * under `ref` so support can correlate. The admin sees either a
 * mapped, fixable message or "<step> failed. Contact support with
 * reference <ref>." — never raw SDK prose.
 *
 * Pass an explicit `mapped` override when the call site has more
 * specific copy (e.g. partial-success states). Omit it to fall back
 * to `describeStripeFailure(error)`.
 */
export function failStep(
  step: string,
  e: unknown,
  context: Record<string, unknown>,
  mapped?: string | null,
): never {
  const ref = stripeRequestRef(e);
  logger.error({ error: e, ref, step, ...context }, `${step} failed`);
  const resolved = mapped === undefined ? describeStripeFailure(e) : mapped;
  if (resolved) {
    throw new ActionError(`${step} failed: ${resolved}`);
  }
  throw new ActionError(
    `${step} failed. Contact support with reference ${ref}.`,
  );
}
