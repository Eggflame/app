import { describe, expect, it } from "vitest";
import { campaignHeaderActionAvailability } from "./campaign-header-actions";

describe("campaignHeaderActionAvailability", () => {
  it("active campaign with an open invoice: every action available", () => {
    const availability = campaignHeaderActionAvailability(
      "active",
      "https://dashboard.stripe.com/invoices/in_123",
      "open",
    );
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: true,
      copyLink: true,
      voidInvoice: true,
      cancel: true,
    });
  });

  it("active campaign with a paid invoice: no void, since Stripe refuses it", () => {
    const availability = campaignHeaderActionAvailability(
      "active",
      "https://dashboard.stripe.com/invoices/in_123",
      "paid",
    );
    expect(availability.voidInvoice).toBe(false);
  });

  it("active campaign with no invoice yet: duplicate, cancel and copy link only", () => {
    const availability = campaignHeaderActionAvailability("active", null);
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: false,
      copyLink: true,
      voidInvoice: false,
      cancel: true,
    });
  });

  it("draft campaign: duplicate and copy link only, since the detail page already exists", () => {
    const availability = campaignHeaderActionAvailability("draft", null);
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: false,
      copyLink: true,
      voidInvoice: false,
      cancel: false,
    });
  });

  it("completed campaign with an invoice: duplicate, view invoice and copy link, no cancel", () => {
    const availability = campaignHeaderActionAvailability(
      "completed",
      "https://dashboard.stripe.com/invoices/in_123",
    );
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: true,
      copyLink: true,
      voidInvoice: false,
      cancel: false,
    });
  });

  it("cancelled campaign: duplicate and copy link only", () => {
    const availability = campaignHeaderActionAvailability("cancelled", null);
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: false,
      copyLink: true,
      voidInvoice: false,
      cancel: false,
    });
  });
});
