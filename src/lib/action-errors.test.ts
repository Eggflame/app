import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import {
  describeStripeFailure,
  failStep,
  stripeRequestRef,
} from "@/lib/action-errors";
import { ActionError } from "@/lib/safe-action";

function makeStripeInvalidRequest(code: string, requestId?: string) {
  return new Stripe.errors.StripeInvalidRequestError({
    message: `stripe ${code}`,
    code,
    type: "invalid_request_error",
    headers: {},
    requestId,
    statusCode: 400,
  });
}

describe("stripeRequestRef", () => {
  it("returns the Stripe requestId when present", () => {
    const err = makeStripeInvalidRequest("country_unsupported", "req_abc123");
    expect(stripeRequestRef(err)).toBe("req_abc123");
  });

  it("returns a fresh UUID for non-Stripe errors", () => {
    const ref = stripeRequestRef(new Error("plain error"));
    expect(ref).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it("returns a fresh UUID when the Stripe error has no requestId", () => {
    const err = makeStripeInvalidRequest("country_unsupported");
    expect(stripeRequestRef(err)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it("recognises a duck-typed Stripe error from a different module instance", () => {
    // Simulates the Next.js/Turbopack case where `instanceof` fails
    // because the SDK was bundled twice. We rely on the SDK's stable
    // own-property shape (`type`, `code`, `requestId`) instead.
    const ducktyped = {
      type: "StripeInvalidRequestError",
      code: "tax_id_invalid",
      requestId: "req_duck",
      message: "Invalid value for eu_vat.",
    };
    expect(stripeRequestRef(ducktyped)).toBe("req_duck");
    expect(describeStripeFailure(ducktyped)).toMatch(/tax id/i);
  });
});

describe("describeStripeFailure", () => {
  it.each([
    ["country_unsupported", /country/i],
    ["email_invalid", /email/i],
    ["parameter_missing", /missing/i],
    ["tax_id_invalid", /tax id/i],
    ["tax_id_already_exists", /tax id/i],
    ["address_invalid", /address/i],
  ])("maps %s to actionable copy", (code, matcher) => {
    const msg = describeStripeFailure(makeStripeInvalidRequest(code));
    expect(msg).toMatch(matcher);
  });

  it("returns null for unmapped Stripe codes", () => {
    expect(
      describeStripeFailure(makeStripeInvalidRequest("not_modelled")),
    ).toBe(null);
  });

  it("returns null for non-Stripe errors", () => {
    expect(describeStripeFailure(new Error("plain"))).toBe(null);
  });
});

describe("failStep", () => {
  it("uses the mapped Stripe message when one is available", () => {
    const err = makeStripeInvalidRequest("country_unsupported", "req_1");
    expect(() => failStep("Stripe account setup", err, {})).toThrowError(
      ActionError,
    );
    try {
      failStep("Stripe account setup", err, {});
    } catch (e) {
      expect((e as Error).message).toBe(
        "Stripe account setup failed: Stripe does not support the selected country for connected accounts.",
      );
    }
  });

  it("falls back to reference + Stripe requestId for unmapped Stripe codes", () => {
    const err = makeStripeInvalidRequest("never_seen_before", "req_xyz");
    try {
      failStep("Stripe billing sync", err, {});
    } catch (e) {
      expect((e as Error).message).toBe(
        "Stripe billing sync failed. Contact support with reference req_xyz.",
      );
    }
  });

  it("falls back to reference + UUID for non-Stripe errors", () => {
    try {
      failStep("User creation", new Error("db down"), {});
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toMatch(
        /^User creation failed\. Contact support with reference [0-9a-f-]{36}\.$/,
      );
    }
  });

  it("respects an explicit mapped override", () => {
    try {
      failStep(
        "Magic link send",
        new Error("timeout"),
        {},
        "Creator was created, but the invite failed. Resend it.",
      );
    } catch (e) {
      expect((e as Error).message).toBe(
        "Magic link send failed: Creator was created, but the invite failed. Resend it.",
      );
    }
  });

  it("respects an explicit null override to force the generic ref message", () => {
    const err = makeStripeInvalidRequest("country_unsupported", "req_1");
    try {
      failStep("Stripe account setup", err, {}, null);
    } catch (e) {
      expect((e as Error).message).toBe(
        "Stripe account setup failed. Contact support with reference req_1.",
      );
    }
  });
});
