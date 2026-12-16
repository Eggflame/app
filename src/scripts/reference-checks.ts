import { db } from "@/lib/prisma";
import type { ReferenceCheck } from "@/scripts/find-broken-references";

type Row = { id: string };

const idSet = (rows: Row[]) => new Set(rows.map((row) => row.id));

const refs = <T extends Row>(rows: T[], ref: (row: T) => string | null) =>
  rows.map((row) => ({ id: row.id, ref: ref(row) }));

export async function loadReferenceChecks(): Promise<ReferenceCheck[]> {
  const [
    organizations,
    brands,
    creators,
    campaigns,
    lineItems,
    deliverables,
    trackedLinks,
    trackedLinkDailyClicks,
    invoices,
    payouts,
    selfBilledInvoices,
    invoiceRecipientEmails,
  ] = await Promise.all([
    db.organization.findMany({ select: { id: true } }),
    db.brand.findMany({ select: { id: true, organizationId: true } }),
    db.creator.findMany({ select: { id: true, organizationId: true } }),
    db.campaign.findMany({ select: { id: true, brandId: true } }),
    db.campaignLineItem.findMany({
      select: { id: true, campaignId: true, creatorId: true },
    }),
    db.deliverable.findMany({ select: { id: true, lineItemId: true } }),
    db.trackedLink.findMany({ select: { id: true, deliverableId: true } }),
    db.trackedLinkDailyClicks.findMany({
      select: { id: true, trackedLinkId: true },
    }),
    db.invoice.findMany({
      select: { id: true, brandId: true, campaignId: true },
    }),
    db.payout.findMany({
      select: { id: true, campaignId: true, lineItemId: true },
    }),
    db.selfBilledInvoice.findMany({
      select: { id: true, payoutId: true, campaignId: true, creatorId: true },
    }),
    db.invoiceRecipientEmail.findMany({
      select: { id: true, invoiceId: true },
    }),
  ]);

  return [
    {
      collection: "Brand",
      relation: "Organization",
      documents: refs(brands, (b) => b.organizationId),
      existingIds: idSet(organizations),
    },
    {
      collection: "Creator",
      relation: "Organization",
      documents: refs(creators, (c) => c.organizationId),
      existingIds: idSet(organizations),
    },
    {
      collection: "Campaign",
      relation: "Brand",
      documents: refs(campaigns, (c) => c.brandId),
      existingIds: idSet(brands),
    },
    {
      collection: "CampaignLineItem",
      relation: "Campaign",
      documents: refs(lineItems, (l) => l.campaignId),
      existingIds: idSet(campaigns),
    },
    {
      collection: "CampaignLineItem",
      relation: "Creator",
      documents: refs(lineItems, (l) => l.creatorId),
      existingIds: idSet(creators),
    },
    {
      collection: "Deliverable",
      relation: "CampaignLineItem",
      documents: refs(deliverables, (d) => d.lineItemId),
      existingIds: idSet(lineItems),
    },
    {
      collection: "TrackedLink",
      relation: "Deliverable",
      documents: refs(trackedLinks, (t) => t.deliverableId),
      existingIds: idSet(deliverables),
    },
    {
      collection: "TrackedLinkDailyClicks",
      relation: "TrackedLink",
      documents: refs(trackedLinkDailyClicks, (c) => c.trackedLinkId),
      existingIds: idSet(trackedLinks),
    },
    {
      collection: "Invoice",
      relation: "Brand",
      documents: refs(invoices, (i) => i.brandId),
      existingIds: idSet(brands),
    },
    {
      collection: "Invoice",
      relation: "Campaign",
      documents: refs(invoices, (i) => i.campaignId),
      existingIds: idSet(campaigns),
    },
    {
      collection: "Payout",
      relation: "Campaign",
      documents: refs(payouts, (p) => p.campaignId),
      existingIds: idSet(campaigns),
    },
    {
      collection: "Payout",
      relation: "CampaignLineItem",
      documents: refs(payouts, (p) => p.lineItemId),
      existingIds: idSet(lineItems),
    },
    {
      collection: "SelfBilledInvoice",
      relation: "Payout",
      documents: refs(selfBilledInvoices, (s) => s.payoutId),
      existingIds: idSet(payouts),
    },
    {
      collection: "SelfBilledInvoice",
      relation: "Campaign",
      documents: refs(selfBilledInvoices, (s) => s.campaignId),
      existingIds: idSet(campaigns),
    },
    {
      collection: "SelfBilledInvoice",
      relation: "Creator",
      documents: refs(selfBilledInvoices, (s) => s.creatorId),
      existingIds: idSet(creators),
    },
    {
      collection: "InvoiceRecipientEmail",
      relation: "Invoice",
      documents: refs(invoiceRecipientEmails, (e) => e.invoiceId),
      existingIds: idSet(invoices),
    },
  ];
}
