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
      cancelCampaign: true,
      deleteDraft: false,
      archive: true,
      unarchive: false,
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

  it("active campaign with an open invoice and a released payout: no void, since the action refuses it", () => {
    const availability = campaignHeaderActionAvailability(
      "active",
      "https://dashboard.stripe.com/invoices/in_123",
      "open",
      false,
      true,
    );
    expect(availability.voidInvoice).toBe(false);
    expect(availability.cancelCampaign).toBe(true);
  });

  it("active campaign with no invoice yet: duplicate and copy link only", () => {
    const availability = campaignHeaderActionAvailability("active", null);
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: false,
      copyLink: true,
      voidInvoice: false,
      cancelCampaign: true,
      deleteDraft: false,
      archive: true,
      unarchive: false,
    });
  });

  it("draft campaign: duplicate, copy link and delete draft only", () => {
    const availability = campaignHeaderActionAvailability("draft", null);
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: false,
      copyLink: true,
      voidInvoice: false,
      cancelCampaign: false,
      deleteDraft: true,
      archive: false,
      unarchive: false,
    });
  });

  it("draft campaign with a Stripe draft invoice: view invoice joins the menu, still no void", () => {
    const availability = campaignHeaderActionAvailability(
      "draft",
      "https://dashboard.stripe.com/invoices/in_123",
      "draft",
    );
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: true,
      copyLink: true,
      voidInvoice: false,
      cancelCampaign: false,
      deleteDraft: true,
      archive: false,
      unarchive: false,
    });
  });

  it("completed campaign with an invoice: duplicate, view invoice and copy link", () => {
    const availability = campaignHeaderActionAvailability(
      "completed",
      "https://dashboard.stripe.com/invoices/in_123",
    );
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: true,
      copyLink: true,
      voidInvoice: false,
      cancelCampaign: false,
      deleteDraft: false,
      archive: true,
      unarchive: false,
    });
  });

  it("cancelled campaign: duplicate and copy link only", () => {
    const availability = campaignHeaderActionAvailability("cancelled", null);
    expect(availability).toEqual({
      duplicate: true,
      viewStripeInvoice: false,
      copyLink: true,
      voidInvoice: false,
      cancelCampaign: false,
      deleteDraft: false,
      archive: true,
      unarchive: false,
    });
  });

  it("archived completed campaign: unarchive instead of archive", () => {
    const availability = campaignHeaderActionAvailability(
      "completed",
      null,
      null,
      true,
    );
    expect(availability.archive).toBe(false);
    expect(availability.unarchive).toBe(true);
  });

  it("draft campaign never offers archive or unarchive", () => {
    const availability = campaignHeaderActionAvailability(
      "draft",
      null,
      null,
      true,
    );
    expect(availability.archive).toBe(false);
    expect(availability.unarchive).toBe(false);
  });
});
