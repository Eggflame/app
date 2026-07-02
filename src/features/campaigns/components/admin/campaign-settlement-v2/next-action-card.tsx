"use client";

import { ArrowUpRight, Check, Loader2, RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  BRAND_NAME,
  CAMPAIGN_CURRENCY,
  DUE_DATE,
  invoiceTotal,
  lineTotal,
  type NextAction,
  PAYMENT_TERMS_DAYS,
  type V2State,
} from "./state";

interface NextActionCardProps {
  state: V2State;
  action: NextAction;
  releasing: boolean;
  onActivate: () => void;
  onFinalize: () => void;
  onRetryInvoice: () => void;
  onRecreateInvoice: () => void;
  onRetrySelfBilled: (creatorId: string) => void;
  onApprove: (creatorIds: string[]) => void;
  onRelease: (creatorIds: string[]) => void;
  onSimulatePayment: () => void;
  onCancelDraft: () => void;
}

type Tone = "action" | "error" | "waiting" | "success";

const toneDot: Record<Tone, string> = {
  action: "bg-primary",
  error: "bg-destructive",
  waiting: "bg-muted-foreground/40",
  success: "bg-success",
};

export function NextActionCard(props: NextActionCardProps) {
  const content = buildContent(props);

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.section
        key={content.key}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border px-4 py-3.5"
      >
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em]",
              content.tone === "error"
                ? "text-destructive"
                : "text-muted-foreground",
            )}
          >
            <span
              className={cn("size-1.5 rounded-full", toneDot[content.tone])}
            />
            {content.eyebrow}
          </p>
          <p className="mt-1 text-sm font-medium">{content.title}</p>
          {content.description && (
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              {content.description}
            </p>
          )}
        </div>
        {content.cta && <div className="shrink-0">{content.cta}</div>}
      </motion.section>
    </AnimatePresence>
  );
}

function buildContent(props: NextActionCardProps): {
  key: string;
  tone: Tone;
  eyebrow: string;
  title: string;
  description?: React.ReactNode;
  cta?: React.ReactNode;
} {
  const { state, action, releasing } = props;
  const total = formatCurrency(invoiceTotal(state), CAMPAIGN_CURRENCY);

  switch (action.kind) {
    case "activate": {
      const disabled = Boolean(action.disabledReason);
      return {
        key: "activate",
        tone: "action",
        eyebrow: "Next up",
        title: "Activate this campaign",
        description: disabled ? (
          <span className="text-destructive">{action.disabledReason}</span>
        ) : (
          `Creates a ${total} draft invoice for ${BRAND_NAME} and seeds ${state.creators.length} payouts.`
        ),
        cta: (
          <div className="flex items-center gap-2">
            <ConfirmDialog
              title="Cancel this draft?"
              description="The draft campaign will be discarded. No invoice was created and no payouts exist yet. This cannot be undone."
              confirmLabel="Cancel draft"
              variant="destructive"
              onConfirm={props.onCancelDraft}
              trigger={
                <Button
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive"
                >
                  Cancel draft
                </Button>
              }
            />
            {disabled ? (
              <Button disabled>Activate campaign</Button>
            ) : (
              <ConfirmDialog
                title="Activate campaign?"
                description={`This creates a ${total} draft Stripe invoice for ${BRAND_NAME} (${PAYMENT_TERMS_DAYS}-day terms) and pending payouts for each creator. The invoice stays a draft until you finalize it.`}
                confirmLabel="Activate"
                onConfirm={props.onActivate}
                trigger={<Button>Activate campaign</Button>}
              />
            )}
          </div>
        ),
      };
    }
    case "finalize":
      return {
        key: "finalize",
        tone: "action",
        eyebrow: "Next up",
        title: "Finalize & send the invoice",
        description: `${total} to ${BRAND_NAME} · due ${formatDate(DUE_DATE)}. Stripe emails it to the brand.`,
        cta: (
          <ConfirmDialog
            title="Finalize and send this invoice?"
            description="The draft invoice will be finalized on Stripe and emailed to the brand. This cannot be undone."
            confirmLabel="Finalize & send"
            onConfirm={props.onFinalize}
            trigger={<Button>Finalize & send</Button>}
          />
        ),
      };
    case "retry-invoice":
      return {
        key: "retry-invoice",
        tone: "error",
        eyebrow: "Action needed",
        title: "The Stripe invoice was never created",
        description:
          "Activation succeeded but invoice creation failed. Retry to create the draft invoice.",
        cta: (
          <Button variant="outline" onClick={props.onRetryInvoice}>
            <RotateCcw className="size-3.5" />
            Retry invoice creation
          </Button>
        ),
      };
    case "resolve-invoice":
      return {
        key: "resolve-invoice",
        tone: "error",
        eyebrow: "Action needed",
        title: `The invoice is ${action.invoice}`,
        description: (
          <>
            Resolve it in{" "}
            <a
              href="https://dashboard.stripe.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-foreground underline-offset-4 hover:underline"
            >
              Stripe
              <ArrowUpRight className="size-3" />
            </a>
            , then issue a replacement to keep settlement moving.
          </>
        ),
        cta: (
          <Button variant="outline" onClick={props.onRecreateInvoice}>
            <RotateCcw className="size-3.5" />
            Recreate invoice
          </Button>
        ),
      };
    case "retry-self-billed":
      return {
        key: "retry-self-billed",
        tone: "error",
        eyebrow: "Action needed",
        title: `${action.creatorName}'s self-billed invoice failed`,
        description:
          "The payout transferred, but the self-billed invoice couldn't be generated.",
        cta: (
          <Button
            variant="outline"
            onClick={() => props.onRetrySelfBilled(action.creatorId)}
          >
            <RotateCcw className="size-3.5" />
            Retry invoice
          </Button>
        ),
      };
    case "release": {
      const creators = state.creators.filter((c) =>
        action.creatorIds.includes(c.id),
      );
      const sum = creators.reduce((acc, c) => acc + c.amount, 0);
      const sumLabel = formatCurrency(sum, CAMPAIGN_CURRENCY);
      return {
        key: `release-${creators.length}`,
        tone: "action",
        eyebrow: "Next up",
        title: `Release ${creators.length} payout${creators.length === 1 ? "" : "s"} · ${sumLabel}`,
        description:
          "Deliverables approved and the invoice is paid. Ready to transfer.",
        cta: (
          <ConfirmDialog
            title={`Release ${creators.length} payout${creators.length === 1 ? "" : "s"}?`}
            description={`This transfers ${sumLabel} to ${creators
              .map((c) => c.name)
              .join(", ")} via Stripe. This action cannot be undone.`}
            confirmLabel="Release now"
            onConfirm={() => props.onRelease(action.creatorIds)}
            isPending={releasing}
            trigger={
              <Button disabled={releasing}>
                {releasing && <Loader2 className="size-4 animate-spin" />}
                Release {sumLabel}
              </Button>
            }
          />
        ),
      };
    }
    case "approve": {
      const count = action.creatorIds.length;
      return {
        key: `approve-${count}`,
        tone: "action",
        eyebrow: "Next up",
        title: `Approve ${count} deliverable${count === 1 ? "" : "s"}`,
        description: action.awaitingPayment
          ? "Sign-off runs independently of payment. The invoice hasn't been paid yet."
          : "The invoice is paid, so approving auto-payout creators releases their transfer immediately.",
        cta: (
          <ConfirmDialog
            title="Approve all pending deliverables?"
            description={
              action.awaitingPayment
                ? "This signs off every pending deliverable. You can undo each until its payout transfer fires."
                : "This signs off every pending deliverable. Creators on auto-payout are released immediately, and a fired transfer can't be undone."
            }
            confirmLabel={`Approve ${count}`}
            onConfirm={() => props.onApprove(action.creatorIds)}
            trigger={
              <Button variant="outline">
                <Check className="size-3.5" />
                Approve all
              </Button>
            }
          />
        ),
      };
    }
    case "waiting-payment":
      return {
        key: "waiting-payment",
        tone: "waiting",
        eyebrow: "Waiting on payment",
        title: `Waiting on ${BRAND_NAME}`,
        description: `Invoice sent · ${total} due ${formatDate(DUE_DATE)}. Everything else is ready.`,
        cta: (
          <Button variant="ghost" size="sm" onClick={props.onSimulatePayment}>
            Simulate brand payment
          </Button>
        ),
      };
    case "settled":
      return {
        key: "settled",
        tone: "success",
        eyebrow: "Settled",
        title: "Fully settled",
        description: `${total} collected · ${formatCurrency(lineTotal(state), CAMPAIGN_CURRENCY)} paid to ${state.creators.length} creators${
          action.pendingSelfBilled > 0
            ? ` · ${action.pendingSelfBilled} self-billed invoice${action.pendingSelfBilled === 1 ? "" : "s"} pending`
            : ""
        }.`,
      };
    case "cancelled": {
      const removed = state.creators.filter((c) => !c.released).length;
      return {
        key: "cancelled",
        tone: "waiting",
        eyebrow: "Cancelled",
        title: "Campaign cancelled",
        description: `${
          state.invoice === "none"
            ? "No invoice existed"
            : state.invoice === "paid"
              ? "The paid invoice must be refunded in Stripe"
              : "The invoice was voided"
        } · ${removed} pending payout${removed === 1 ? "" : "s"} removed. No further lifecycle actions are available.`,
      };
    }
  }
}
