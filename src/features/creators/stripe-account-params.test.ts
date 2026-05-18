import { describe, expect, it } from "vitest";
import { buildCreatorAccountCreateParams } from "./stripe-account-params";

const baseInput = {
  country: "NL",
  email: "owner@example.com",
  organizationId: "org_123",
  organizationName: "ArjanCodes",
};

describe("buildCreatorAccountCreateParams", () => {
  it("lowercases the ISO country code on identity.country", () => {
    const params = buildCreatorAccountCreateParams(baseInput);
    expect(params.identity?.country).toBe("nl");
  });

  it("requests card_payments on the merchant configuration", () => {
    const params = buildCreatorAccountCreateParams(baseInput);
    expect(
      params.configuration?.merchant?.capabilities?.card_payments?.requested,
    ).toBe(true);
  });

  it("requests stripe_transfers on the recipient configuration", () => {
    const params = buildCreatorAccountCreateParams(baseInput);
    expect(
      params.configuration?.recipient?.capabilities?.stripe_balance
        ?.stripe_transfers?.requested,
    ).toBe(true);
  });

  it("sets the dashboard to express", () => {
    const params = buildCreatorAccountCreateParams(baseInput);
    expect(params.dashboard).toBe("express");
  });

  it("assigns fees and losses to the application", () => {
    const params = buildCreatorAccountCreateParams(baseInput);
    expect(params.defaults?.responsibilities?.fees_collector).toBe(
      "application",
    );
    expect(params.defaults?.responsibilities?.losses_collector).toBe(
      "application",
    );
  });

  it("round-trips the organization identifiers into the payload", () => {
    const params = buildCreatorAccountCreateParams(baseInput);
    expect(params.contact_email).toBe("owner@example.com");
    expect(params.display_name).toBe("ArjanCodes");
    expect(params.metadata?.organizationId).toBe("org_123");
  });
});
