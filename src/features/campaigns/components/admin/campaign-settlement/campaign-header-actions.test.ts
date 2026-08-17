import { describe, expect, it } from "vitest";
import { campaignHeaderActionAvailability } from "./campaign-header-actions";

describe("campaignHeaderActionAvailability", () => {
  it("active campaign with an invoice: every action available", () => {
    const availability = campaignHeaderActionAvailability(
      "active",
      "https://dashboard.stripe.com/invoices/in_123",
    );
    expect(availability).toEqual({
      viewStripeInvoice: true,
      copyLink: true,
      cancel: true,
    });
  });

  it("active campaign with no invoice yet: cancel and copy link only", () => {
    const availability = campaignHeaderActionAvailability("active", null);
    expect(availability).toEqual({
      viewStripeInvoice: false,
      copyLink: true,
      cancel: true,
    });
  });

  it("draft campaign: only copy link, since the detail page already exists", () => {
    const availability = campaignHeaderActionAvailability("draft", null);
    expect(availability).toEqual({
      viewStripeInvoice: false,
      copyLink: true,
      cancel: false,
    });
  });

  it("completed campaign with an invoice: view invoice and copy link, no cancel", () => {
    const availability = campaignHeaderActionAvailability(
      "completed",
      "https://dashboard.stripe.com/invoices/in_123",
    );
    expect(availability).toEqual({
      viewStripeInvoice: true,
      copyLink: true,
      cancel: false,
    });
  });

  it("cancelled campaign: copy link only", () => {
    const availability = campaignHeaderActionAvailability("cancelled", null);
    expect(availability).toEqual({
      viewStripeInvoice: false,
      copyLink: true,
      cancel: false,
    });
  });
});
