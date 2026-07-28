import { describe, expect, it } from "vitest";
import type { AdminNotificationItem } from "./db";
import { notificationHref } from "./routing";

function makeNotification(
  overrides: Partial<AdminNotificationItem> = {},
): AdminNotificationItem {
  return {
    id: "n_1",
    type: "generic",
    title: "Something happened",
    body: null,
    entity: null,
    entityId: null,
    readAt: null,
    createdAt: new Date("2026-07-28T10:00:00Z"),
    campaignId: null,
    ...overrides,
  };
}

describe("notificationHref", () => {
  it("deep links a self-billing failure to the campaign payouts tab", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "self_billing_failed",
          entity: "payout",
          entityId: "po_1",
          campaignId: "cmp_1",
        }),
      ),
    ).toBe("/admin/campaigns/cmp_1?tab=payouts#payout-po_1");
  });

  it("falls through when a self-billing failure has no campaignId", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "self_billing_failed",
          entity: "creator",
          entityId: "cr_1",
          campaignId: null,
        }),
      ),
    ).toBe("/admin/creators/cr_1");
  });

  it("falls through when a self-billing failure has no entityId", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "self_billing_failed",
          entity: "payout",
          entityId: null,
          campaignId: "cmp_1",
        }),
      ),
    ).toBe("/admin/campaigns/cmp_1?tab=payouts#payout-null");
  });

  it("links a campaign notification to the campaign detail page", () => {
    expect(
      notificationHref(
        makeNotification({ entity: "campaign", entityId: "cmp_1" }),
      ),
    ).toBe("/admin/campaigns/cmp_1");
  });

  it("links an invoice notification to the invoice detail page", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "invoice_paid",
          entity: "invoice",
          entityId: "inv_1",
        }),
      ),
    ).toBe("/admin/invoices/inv_1");
  });

  it("links a payout notification to the campaign payouts tab", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "transfer_failed",
          entity: "payout",
          entityId: "po_1",
          campaignId: "cmp_1",
        }),
      ),
    ).toBe("/admin/campaigns/cmp_1?tab=payouts#payout-po_1");
  });

  it("interpolates a literal 'null' anchor when a payout row has a campaignId but no entityId", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "transfer_failed",
          entity: "payout",
          entityId: null,
          campaignId: "cmp_1",
        }),
      ),
    ).toBe("/admin/campaigns/cmp_1?tab=payouts#payout-null");
  });

  it("links a creator notification to the creator detail page", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "creator_verified",
          entity: "creator",
          entityId: "org_cr_1",
        }),
      ),
    ).toBe("/admin/creators/org_cr_1");
  });

  it("prefers the self-billing branch over the plain payout branch", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "self_billing_failed",
          entity: "payout",
          entityId: "po_9",
          campaignId: "cmp_9",
        }),
      ),
    ).toBe("/admin/campaigns/cmp_9?tab=payouts#payout-po_9");
  });

  it("prefers the campaign branch over the invoice branch", () => {
    expect(
      notificationHref(
        makeNotification({ entity: "campaign", entityId: "cmp_2" }),
      ),
    ).toBe("/admin/campaigns/cmp_2");
  });

  it("returns null when a payout notification has no campaignId", () => {
    expect(
      notificationHref(
        makeNotification({
          type: "transfer_failed",
          entity: "payout",
          entityId: "po_1",
          campaignId: null,
        }),
      ),
    ).toBeNull();
  });

  it("returns null when an entity has no id", () => {
    expect(
      notificationHref(
        makeNotification({ entity: "campaign", entityId: null }),
      ),
    ).toBeNull();
    expect(
      notificationHref(makeNotification({ entity: "invoice", entityId: null })),
    ).toBeNull();
    expect(
      notificationHref(makeNotification({ entity: "creator", entityId: null })),
    ).toBeNull();
  });

  it("returns null for an unrecognised entity and for no entity at all", () => {
    expect(
      notificationHref(makeNotification({ entity: "brand", entityId: "b_1" })),
    ).toBeNull();
    expect(notificationHref(makeNotification())).toBeNull();
  });
});
