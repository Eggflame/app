import type { AdminNotificationItem } from "@/features/notifications/db";

/**
 * Resolve an admin notification to a destination URL. Returns null when
 * we don't have enough context to deep-link (the dropdown should then
 * render the row as non-clickable for navigation but still markable as read).
 */
export function notificationHref(n: AdminNotificationItem): string | null {
  if (n.type === "self_billing_failed" && n.campaignId && n.entityId) {
    return `/admin/campaigns/${n.campaignId}?tab=payouts#payout-${n.entityId}`;
  }
  if (n.entity === "campaign" && n.entityId) {
    return `/admin/campaigns/${n.entityId}`;
  }
  if (n.entity === "invoice" && n.entityId) {
    return `/admin/invoices/${n.entityId}`;
  }
  if (n.entity === "payout" && n.campaignId) {
    return `/admin/campaigns/${n.campaignId}?tab=payouts#payout-${n.entityId}`;
  }
  if (n.entity === "creator" && n.entityId) {
    return `/admin/creators/${n.entityId}`;
  }
  return null;
}
