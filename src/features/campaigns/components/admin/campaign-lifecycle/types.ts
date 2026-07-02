import type { EnrichedPayout } from "@/features/payouts/db";
import type { Campaign } from "@/generated/prisma/client";

export type BrandRel = {
  paymentTerms: number | null;
  organization: { name: string };
};

export type LineItemRel = {
  id: string;
  description: string;
  amount: number;
  creatorId: string;
  creator: { id: string; organization: { name: string } };
};

export type InvoiceSummary = {
  id: string;
  stripeInvoiceStatus: string | null;
  stripeInvoicePaidAt: Date | null;
  stripeInvoiceDueDate: Date | null;
  stripeInvoiceAmountDue: number | null;
  stripeInvoiceHostedUrl: string | null;
  stripeDashboardUrl: string;
  currency: string;
  createdAt: Date;
} | null;

export type CampaignWithRelations = Campaign & {
  brand: BrandRel | null;
  lineItems: LineItemRel[];
};

export interface CampaignLifecycleProps {
  campaign: CampaignWithRelations;
  invoice: InvoiceSummary;
  payouts: EnrichedPayout[];
  invoicePaid: boolean;
  platformFeeAmount: number;
  /** Deliverable ids still awaiting sign-off — drives the inline "Approve all" CTA. */
  pendingDeliverableIds: string[];
}

export type StepState = "done" | "current" | "pending" | "error";

export interface Step {
  id: string;
  label: string;
  state: StepState;
  meta?: React.ReactNode;
  linkHref?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}

export type LifecycleContext = {
  campaign: CampaignWithRelations;
  invoice: InvoiceSummary;
  invoicePaid: boolean;
  platformFeeAmount: number;
  isActivated: boolean;
  isCompleted: boolean;
  invoiceBroken: boolean;
  invoiceIsDraft: boolean;
  invoiceSent: boolean;
  invoiceAmount: number;
  totalPayouts: number;
  approvedCount: number;
  allDeliverablesApproved: boolean;
  releasedCount: number;
  allPayoutsReleased: boolean;
  latestTransferAt: Date | null;
  issuedSelfBilled: number;
  failedSelfBilled: number;
  failedSelfBilledPayoutId: string | null;
  allSelfBilledIssued: boolean;
  pendingDeliverableIds: string[];
  eligiblePayoutIds: string[];
};
