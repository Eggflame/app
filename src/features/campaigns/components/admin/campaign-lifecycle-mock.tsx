"use client";

import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { DetailHeader } from "@/components/shared/admin/shared/detail-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  ActivateDialog,
  CampaignLifecycle,
  CancelCampaignButton,
} from "@/features/campaigns/components/admin/campaign-lifecycle";
import type {
  CampaignWithRelations,
  InvoiceSummary,
} from "@/features/campaigns/components/admin/campaign-lifecycle/types";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
import { CampaignReadOnlyDetails } from "@/features/campaigns/components/admin/campaign-read-only-details";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import type { CampaignStatus } from "@/features/campaigns/status";
import type { EnrichedPayout } from "@/features/payouts/db";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { formatDate } from "@/lib/format";

// ---------------------------------------------------------------------------
// Static fixtures — a fake campaign that never touches the database. The whole
// page is driven by the control panel below so the lifecycle UI can be viewed
// in every state without seeding real data.
// ---------------------------------------------------------------------------

const CAMPAIGN_CURRENCY = "EUR";
const PLATFORM_FEE_CENTS = 25_000;
const CREATED_AT = new Date("2026-05-14T10:00:00Z");
const ACTIVATED_AT = new Date("2026-05-15T09:00:00Z");
const PAID_AT = new Date("2026-06-02T14:30:00Z");
const COMPLETED_AT = new Date("2026-06-05T16:00:00Z");
const DUE_DATE = new Date("2026-06-13T00:00:00Z");
const BRAND_NAME = "Nordic Bloom";
const CAMPAIGN_NAME = "Summer Skincare Launch";

const FX_RATES: Record<string, number> = { USD: 1.08, GBP: 0.85 };

type Fixture = {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorSlug: string;
  currency: string;
  description: string;
  amount: number;
  channel: {
    platform: ChannelPlatform;
    handle: string;
    followerCount: number | null;
  };
  payoutMode: "auto" | "manual";
};

const FIXTURES: Fixture[] = [
  {
    id: "li_luna",
    creatorId: "cr_luna",
    creatorName: "Luna Rivers",
    creatorSlug: "luna-rivers",
    currency: "USD",
    description: "1 Reel + 3 Stories",
    amount: 120_000,
    channel: {
      platform: "instagram",
      handle: "@lunarivers",
      followerCount: 248_000,
    },
    payoutMode: "auto",
  },
  {
    id: "li_milo",
    creatorId: "cr_milo",
    creatorName: "Milo Chen",
    creatorSlug: "milo-chen",
    currency: "EUR",
    description: "2 long-form YouTube integrations",
    amount: 350_000,
    channel: {
      platform: "youtube",
      handle: "@milocreates",
      followerCount: 512_000,
    },
    payoutMode: "manual",
  },
  {
    id: "li_aria",
    creatorId: "cr_aria",
    creatorName: "Aria Novak",
    creatorSlug: "aria-novak",
    currency: "GBP",
    description: "3 TikToks",
    amount: 80_000,
    channel: {
      platform: "tiktok",
      handle: "@arianovak",
      followerCount: 96_000,
    },
    payoutMode: "auto",
  },
];

const LINE_ITEMS_TOTAL = FIXTURES.reduce((sum, f) => sum + f.amount, 0);

// ---------------------------------------------------------------------------
// Control-panel state
// ---------------------------------------------------------------------------

export type InvoiceState =
  | "none"
  | "draft"
  | "open"
  | "paid"
  | "uncollectible"
  | "void";
export type Level = "none" | "partial" | "all";
export type SelfBilledLevel = "none" | "partial" | "all" | "failed";

export interface MockInitialState {
  status?: CampaignStatus;
  invoice?: InvoiceState;
  deliverables?: Level;
  released?: Level;
  selfBilled?: SelfBilledLevel;
  platformFee?: boolean;
}

const STATUS_OPTIONS: { value: CampaignStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const INVOICE_OPTIONS: { value: InvoiceState; label: string }[] = [
  { value: "none", label: "Not created" },
  { value: "draft", label: "Draft (created)" },
  { value: "open", label: "Open (sent)" },
  { value: "paid", label: "Paid" },
  { value: "uncollectible", label: "Uncollectible" },
  { value: "void", label: "Void" },
];

const LEVEL_OPTIONS: { value: Level; label: string }[] = [
  { value: "none", label: "None (0/3)" },
  { value: "partial", label: "Partial (1/3)" },
  { value: "all", label: "All (3/3)" },
];

const SELF_BILLED_OPTIONS: { value: SelfBilledLevel; label: string }[] = [
  { value: "none", label: "None pending" },
  { value: "partial", label: "Partial (1/3)" },
  { value: "all", label: "All issued (3/3)" },
  { value: "failed", label: "One failed" },
];

function levelToCount(level: Level): number {
  if (level === "none") return 0;
  if (level === "partial") return 1;
  return FIXTURES.length;
}

export function CampaignLifecycleMock({
  initial,
}: {
  initial?: MockInitialState;
}) {
  const [status, setStatus] = useState<CampaignStatus>(
    initial?.status ?? "active",
  );
  const [invoiceState, setInvoiceState] = useState<InvoiceState>(
    initial?.invoice ?? "open",
  );
  const [deliverables, setDeliverables] = useState<Level>(
    initial?.deliverables ?? "partial",
  );
  const [released, setReleased] = useState<Level>(initial?.released ?? "none");
  const [selfBilled, setSelfBilled] = useState<SelfBilledLevel>(
    initial?.selfBilled ?? "none",
  );
  const [platformFee, setPlatformFee] = useState(initial?.platformFee ?? true);

  const reset = () => {
    setStatus("active");
    setInvoiceState("open");
    setDeliverables("partial");
    setReleased("none");
    setSelfBilled("none");
    setPlatformFee(true);
  };

  const platformFeeAmount = platformFee ? PLATFORM_FEE_CENTS : 0;
  const isDraft = status === "draft";
  const invoicePaid = invoiceState === "paid";

  const campaign = useMemo<CampaignWithRelations>(
    () => ({
      id: "mock_campaign",
      name: CAMPAIGN_NAME,
      brief:
        "Introduce the new mineral SPF range across short-form video. Emphasise the reef-safe formula and the refill program. One key message per creator, no competitor mentions.",
      referenceId: "PO-2026-0142",
      status: status as CampaignWithRelations["status"],
      currency: CAMPAIGN_CURRENCY,
      platformFeeAmount,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      activatedAt: status === "draft" ? null : ACTIVATED_AT,
      completedAt: status === "completed" ? COMPLETED_AT : null,
      brandId: "mock_brand",
      brand: { paymentTerms: 30, organization: { name: BRAND_NAME } },
      lineItems: FIXTURES.map((f) => ({
        id: f.id,
        description: f.description,
        amount: f.amount,
        creatorId: f.creatorId,
        creator: {
          id: f.creatorId,
          organization: { name: f.creatorName },
        },
      })),
    }),
    [status, platformFeeAmount],
  );

  const invoice = useMemo<InvoiceSummary>(() => {
    if (invoiceState === "none") return null;
    const total = LINE_ITEMS_TOTAL + platformFeeAmount;
    // Stripe reports amount_due: 0 on drafts until finalized.
    const finalized = invoiceState !== "draft";
    return {
      id: "mock_invoice",
      stripeInvoiceStatus: invoiceState,
      stripeInvoicePaidAt: invoicePaid ? PAID_AT : null,
      stripeInvoiceDueDate: finalized ? DUE_DATE : null,
      stripeInvoiceAmountDue: finalized ? total : 0,
      stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/mock",
      stripeDashboardUrl: "https://dashboard.stripe.com/invoices/mock_invoice",
      currency: CAMPAIGN_CURRENCY,
      createdAt: CREATED_AT,
    };
  }, [invoiceState, invoicePaid, platformFeeAmount]);

  const { previewRows, payouts } = useMemo(() => {
    if (isDraft) {
      return {
        previewRows: [] as LineItemPreviewRow[],
        payouts: [] as EnrichedPayout[],
      };
    }

    const approvedCount = levelToCount(deliverables);
    const releasedCount = levelToCount(released);

    const rows: LineItemPreviewRow[] = FIXTURES.map((f, i) => ({
      id: f.id,
      description: f.description,
      amountCents: f.amount,
      creator: {
        name: f.creatorName,
        currency: f.currency,
        primaryChannel: f.channel,
      },
      estimatedAmountCents:
        f.currency === CAMPAIGN_CURRENCY
          ? null
          : Math.round(f.amount * (FX_RATES[f.currency] ?? 1)),
      deliverable: {
        id: `del_${f.id}`,
        status: i < approvedCount ? "approved" : "pending",
        description: f.description,
      },
      payoutMode: f.payoutMode,
    }));

    const enriched: EnrichedPayout[] = FIXTURES.map((f, i) => {
      const isReleased = i < releasedCount;
      const selfBillingStatus = resolveSelfBilling(selfBilled, i);
      return {
        id: `po_${f.id}`,
        stripeTransferId: isReleased ? `tr_${f.id}` : null,
        selfBillingStatus,
        createdAt: CREATED_AT,
        campaign: { id: "mock_campaign", name: CAMPAIGN_NAME },
        brand: { id: "mock_brand", name: BRAND_NAME, slug: "nordic-bloom" },
        creator: { id: f.creatorId, name: f.creatorName, slug: f.creatorSlug },
        lineItem: {
          id: f.id,
          description: f.description,
          amount: f.amount,
          deliverable: { status: i < approvedCount ? "approved" : "pending" },
        },
        transfer: isReleased
          ? {
              id: `tr_${f.id}`,
              amount: Math.round(f.amount * (FX_RATES[f.currency] ?? 1)),
              currency: f.currency,
              created: PAID_AT,
            }
          : null,
        selfBilledInvoice:
          selfBillingStatus === "issued"
            ? {
                hostedUrl: "https://invoice.stripe.com/i/sb",
                number: `SB-00${i + 1}`,
              }
            : null,
      };
    });

    return { previewRows: rows, payouts: enriched };
  }, [isDraft, deliverables, released, selfBilled]);

  const pendingDeliverableIds = previewRows
    .filter((r) => r.deliverable && r.deliverable.status !== "approved")
    .map((r) => r.deliverable?.id)
    .filter((id): id is string => Boolean(id));

  return (
    <>
      <MockControls
        status={status}
        onStatus={setStatus}
        invoiceState={invoiceState}
        onInvoiceState={setInvoiceState}
        deliverables={deliverables}
        onDeliverables={setDeliverables}
        released={released}
        onReleased={setReleased}
        selfBilled={selfBilled}
        onSelfBilled={setSelfBilled}
        platformFee={platformFee}
        onPlatformFee={setPlatformFee}
        onReset={reset}
      />

      <div className="container mx-auto space-y-6">
        <DetailHeader
          name={campaign.name}
          status={campaign.status}
          subtitle={
            <>
              <span>{campaign.brand?.organization.name || "No brand"}</span>
              <span className="text-muted-foreground">·</span>
              <span>Created {formatDate(campaign.createdAt)}</span>
            </>
          }
          actions={
            isDraft && (
              <>
                <CancelCampaignButton campaign={campaign} />
                <ActivateDialog
                  campaign={campaign}
                  platformFeeAmount={campaign.platformFeeAmount}
                />
              </>
            )
          }
        />

        {isDraft ? (
          <EditCampaignForm
            initialData={campaign}
            brands={[{ id: "mock_brand", name: BRAND_NAME }]}
            creators={FIXTURES.map((f) => ({
              id: f.creatorId,
              name: f.creatorName,
              currency: f.currency,
              primaryChannel: f.channel,
            }))}
            lineItems={FIXTURES.map((f) => ({
              id: f.id,
              description: f.description,
              amount: f.amount,
              creatorId: f.creatorId,
            }))}
            fxRates={FX_RATES}
          />
        ) : (
          <div className="grid gap-x-12 gap-y-8 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <CampaignReadOnlyDetails
                campaign={campaign}
                previewRows={previewRows}
                payouts={payouts}
                invoice={invoice}
                invoicePaid={invoicePaid}
              />
            </div>
            <div className="lg:sticky lg:top-20 lg:self-start">
              <CampaignLifecycle
                campaign={campaign}
                invoice={invoice}
                payouts={payouts}
                invoicePaid={invoicePaid}
                platformFeeAmount={campaign.platformFeeAmount}
                pendingDeliverableIds={pendingDeliverableIds}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function resolveSelfBilling(
  level: SelfBilledLevel,
  index: number,
): EnrichedPayout["selfBillingStatus"] {
  switch (level) {
    case "none":
      return "pending";
    case "partial":
      return index === 0 ? "issued" : "pending";
    case "all":
      return "issued";
    case "failed":
      return index === 0 ? "failed" : "issued";
  }
}

interface MockControlsProps {
  status: CampaignStatus;
  onStatus: (v: CampaignStatus) => void;
  invoiceState: InvoiceState;
  onInvoiceState: (v: InvoiceState) => void;
  deliverables: Level;
  onDeliverables: (v: Level) => void;
  released: Level;
  onReleased: (v: Level) => void;
  selfBilled: SelfBilledLevel;
  onSelfBilled: (v: SelfBilledLevel) => void;
  platformFee: boolean;
  onPlatformFee: (v: boolean) => void;
  onReset: () => void;
}

function MockControls({
  status,
  onStatus,
  invoiceState,
  onInvoiceState,
  deliverables,
  onDeliverables,
  released,
  onReleased,
  selfBilled,
  onSelfBilled,
  platformFee,
  onPlatformFee,
  onReset,
}: MockControlsProps) {
  return (
    <div className="fixed bottom-6 right-6 z-50">
      <Popover>
        <PopoverTrigger asChild>
          <Button size="sm" className="shadow-lg">
            <SlidersHorizontal className="size-4" />
            Mock controls
            <Badge variant="warning" className="ml-1">
              MOCK
            </Badge>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          side="top"
          className="w-80 space-y-4"
          collisionPadding={16}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Lifecycle playground</p>
              <p className="text-xs text-muted-foreground">
                Drives the page from in-memory fixtures.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={onReset}>
              <RotateCcw className="size-3.5" />
              Reset
            </Button>
          </div>
          <div className="space-y-3">
            <ControlSelect
              label="Campaign status"
              value={status}
              onChange={(v) => onStatus(v as CampaignStatus)}
              options={STATUS_OPTIONS}
            />
            <ControlSelect
              label="Invoice"
              value={invoiceState}
              onChange={(v) => onInvoiceState(v as InvoiceState)}
              options={INVOICE_OPTIONS}
              disabled={status === "draft"}
            />
            <ControlSelect
              label="Deliverables approved"
              value={deliverables}
              onChange={(v) => onDeliverables(v as Level)}
              options={LEVEL_OPTIONS}
              disabled={status === "draft"}
            />
            <ControlSelect
              label="Payouts released"
              value={released}
              onChange={(v) => onReleased(v as Level)}
              options={LEVEL_OPTIONS}
              disabled={status === "draft"}
            />
            <ControlSelect
              label="Self-billed invoices"
              value={selfBilled}
              onChange={(v) => onSelfBilled(v as SelfBilledLevel)}
              options={SELF_BILLED_OPTIONS}
              disabled={status === "draft"}
            />
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">
                Platform fee
              </Label>
              <div className="flex h-9 items-center gap-2">
                <Switch checked={platformFee} onCheckedChange={onPlatformFee} />
                <span className="text-sm text-muted-foreground">
                  {platformFee ? "€250.00" : "None"}
                </span>
              </div>
            </div>
          </div>
          <p className="border-t pt-3 text-xs text-muted-foreground">
            Nothing is persisted. In-page buttons (activate, finalize, approve,
            release) call real server actions against fake IDs and will error —
            use these controls to move between states.
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function ControlSelect<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: T;
  onChange: (v: string) => void;
  options: { value: T; label: string }[];
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
