export const PLATFORM_WEBHOOK_EVENTS = [
  "invoice.finalized",
  "invoice.sent",
  "invoice.voided",
  "invoice.marked_uncollectible",
  "invoice.updated",
  "invoice.paid",
  "invoice.deleted",
  "balance.available",
  "transfer.created",
  "transfer.updated",
  "transfer.reversed",
  "charge.refunded",
  "credit_note.created",
  "credit_note.voided",
  "customer.updated",
  "customer.tax_id.created",
  "customer.tax_id.updated",
  "customer.tax_id.deleted",
] as const;

export const CONNECT_WEBHOOK_EVENTS = [
  "v2.core.account.updated",
  "v2.core.account[configuration.merchant].capability_status_updated",
  "v2.core.account[configuration.recipient].capability_status_updated",
  "v2.core.account[requirements].updated",
  "v2.core.account[identity].updated",
  "v2.core.account[defaults].updated",
] as const;
