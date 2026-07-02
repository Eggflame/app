"use client";

import { FlaskConical, MoreHorizontal, RotateCcw } from "lucide-react";
import { MotionConfig } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { DetailHeader } from "@/components/shared/admin/shared/detail-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import type { MockInitialState } from "@/features/campaigns/components/admin/campaign-lifecycle-mock";
import { formatCurrency, formatDate } from "@/lib/format";
import { ActivityLog } from "./activity-log";
import { DraftEditor } from "./draft-editor";
import { MoneyStrip } from "./header-strip";
import { NextActionCard } from "./next-action-card";
import { SettlementTable } from "./settlement-table";
import {
  BRAND_NAME,
  buildInitialState,
  CAMPAIGN_CURRENCY,
  CREATED_AT,
  CREATOR_POOL,
  deriveNextAction,
  invoiceTotal,
  payoutLabel,
  type V2Creator,
  type V2Event,
  type V2State,
} from "./state";

const PRESETS: { id: string; label: string; initial: MockInitialState }[] = [
  { id: "draft", label: "Draft", initial: { status: "draft" } },
  {
    id: "invoice-draft",
    label: "Active · invoice draft",
    initial: { status: "active", invoice: "draft", deliverables: "none" },
  },
  {
    id: "awaiting",
    label: "Active · awaiting payment",
    initial: { status: "active", invoice: "open", deliverables: "partial" },
  },
  {
    id: "ready-release",
    label: "Paid · ready to release",
    initial: {
      status: "active",
      invoice: "paid",
      deliverables: "all",
      released: "none",
    },
  },
  {
    id: "partial",
    label: "Partially released",
    initial: {
      status: "active",
      invoice: "paid",
      deliverables: "all",
      released: "partial",
      selfBilled: "partial",
    },
  },
  {
    id: "settled",
    label: "Fully settled",
    initial: {
      status: "completed",
      invoice: "paid",
      deliverables: "all",
      released: "all",
      selfBilled: "all",
    },
  },
  {
    id: "invoice-missing",
    label: "Error · invoice never created",
    initial: { status: "active", invoice: "none" },
  },
  {
    id: "uncollectible",
    label: "Error · invoice uncollectible",
    initial: {
      status: "active",
      invoice: "uncollectible",
      deliverables: "partial",
    },
  },
  {
    id: "selfbilled-failed",
    label: "Error · self-billed failed",
    initial: {
      status: "completed",
      invoice: "paid",
      deliverables: "all",
      released: "all",
      selfBilled: "failed",
    },
  },
  { id: "cancelled", label: "Cancelled", initial: { status: "cancelled" } },
];

export function CampaignSettlementV2Mock({
  initial,
}: {
  initial?: MockInitialState;
}) {
  const [state, setState] = useState<V2State>(() => buildInitialState(initial));
  const [releasingIds, setReleasingIds] = useState<string[]>([]);
  const [flashIds, setFlashIds] = useState<string[]>([]);
  const [preset, setPreset] = useState("");
  const [failSelfBilled, setFailSelfBilled] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const failRef = useRef(failSelfBilled);
  failRef.current = failSelfBilled;
  const seqRef = useRef(0);

  const event = (label: string, action?: V2Event["action"]): V2Event => {
    seqRef.current += 1;
    return { id: `live-${seqRef.current}`, at: new Date(), label, action };
  };

  const patchCreators = (
    prev: V2State,
    ids: string[],
    patch: Partial<V2Creator>,
  ): V2Creator[] =>
    prev.creators.map((c) => (ids.includes(c.id) ? { ...c, ...patch } : c));

  const activate = () => {
    setState((prev) => ({
      ...prev,
      status: "active",
      invoice: "draft",
      events: [
        ...prev.events,
        event("Campaign activated · payouts seeded"),
        event(
          `Draft invoice created · ${formatCurrency(invoiceTotal(prev), CAMPAIGN_CURRENCY)}`,
          {
            label: "View in Stripe",
            href: "https://dashboard.stripe.com/invoices/in_mock",
          },
        ),
      ],
    }));
    toast.success("Campaign activated");
  };

  const finalize = () => {
    setState((prev) => ({
      ...prev,
      invoice: "open",
      events: [
        ...prev.events,
        event("Invoice finalized and emailed to brand", {
          label: "View invoice",
          href: "https://invoice.stripe.com/i/mock",
        }),
      ],
    }));
    toast.success("Invoice finalized and sent to brand");
  };

  const recreateInvoice = () => {
    setState((prev) => ({
      ...prev,
      invoice: "draft",
      events: [...prev.events, event("Replacement draft invoice created")],
    }));
    toast.success("Draft invoice created");
  };

  const simulatePayment = () => {
    let autoIds: string[] = [];
    setState((prev) => {
      autoIds = prev.creators
        .filter((c) => c.approved && !c.released && c.payoutMode === "auto")
        .map((c) => c.id);
      return {
        ...prev,
        invoice: "paid",
        paidAt: new Date(),
        events: [
          ...prev.events,
          event(
            `Invoice paid by brand · ${formatCurrency(invoiceTotal(prev), CAMPAIGN_CURRENCY)}`,
          ),
        ],
      };
    });
    toast.success("Invoice paid");
    if (autoIds.length > 0) release(autoIds);
  };

  const approve = (ids: string[]) => {
    let autoIds: string[] = [];
    setState((prev) => {
      const names = prev.creators
        .filter((c) => ids.includes(c.id))
        .map((c) => c.name);
      autoIds =
        prev.invoice === "paid"
          ? prev.creators
              .filter((c) => ids.includes(c.id) && c.payoutMode === "auto")
              .map((c) => c.id)
          : [];
      return {
        ...prev,
        creators: patchCreators(prev, ids, { approved: true }),
        events: [
          ...prev.events,
          ...names.map((name) => event(`Approved ${name}'s deliverable`)),
        ],
      };
    });
    toast.success(
      ids.length === 1
        ? "Deliverable approved"
        : `Approved ${ids.length} deliverables`,
    );
    if (autoIds.length > 0) release(autoIds);
  };

  const unapprove = (id: string) => {
    setState((prev) => {
      const name = prev.creators.find((c) => c.id === id)?.name ?? "creator";
      return {
        ...prev,
        creators: patchCreators(prev, [id], { approved: false }),
        events: [
          ...prev.events,
          event(`Reverted ${name}'s deliverable to pending`),
        ],
      };
    });
  };

  const release = (ids: string[]) => {
    setReleasingIds((prev) => [...new Set([...prev, ...ids])]);
    setTimeout(() => {
      const failFirst = failRef.current;
      setState((prev) => {
        const events = [...prev.events];
        const creators = prev.creators.map((c) => {
          if (!ids.includes(c.id)) return c;
          const failed = failFirst && c.id === ids[0];
          events.push(event(`Released ${payoutLabel(c)} to ${c.name}`));
          events.push(
            failed
              ? event(`Self-billed invoice for ${c.name} failed`)
              : event(`Self-billed invoice issued for ${c.name}`, {
                  label: "View invoice",
                  href: "https://invoice.stripe.com/i/mock",
                }),
          );
          return {
            ...c,
            released: true,
            selfBilled: failed ? ("failed" as const) : ("issued" as const),
          };
        });
        const allReleased = creators.every((c) => c.released);
        if (allReleased && prev.status !== "completed") {
          events.push(event("Campaign completed · all payouts released"));
        }
        return {
          ...prev,
          creators,
          status: allReleased ? "completed" : prev.status,
          events,
        };
      });
      setReleasingIds((prev) => prev.filter((id) => !ids.includes(id)));
      setFlashIds(ids);
      setTimeout(() => setFlashIds([]), 1600);
      if (failFirst) {
        setFailSelfBilled(false);
        toast.warning(
          `Released ${ids.length} payout${ids.length === 1 ? "" : "s"} · 1 self-billed invoice failed`,
        );
      } else {
        toast.success(
          `Released ${ids.length} payout${ids.length === 1 ? "" : "s"}`,
        );
      }
    }, 900);
  };

  const retrySelfBilled = (id: string) => {
    setState((prev) => {
      const name = prev.creators.find((c) => c.id === id)?.name ?? "creator";
      return {
        ...prev,
        creators: patchCreators(prev, [id], { selfBilled: "issued" }),
        events: [
          ...prev.events,
          event(`Self-billed invoice issued for ${name} (retry)`),
        ],
      };
    });
    toast.success("Self-billed invoice issued");
  };

  const cancel = () => {
    setState((prev) => ({
      ...prev,
      status: "cancelled",
      invoice:
        prev.invoice === "none" || prev.invoice === "paid"
          ? prev.invoice
          : "void",
      events: [...prev.events, event("Campaign cancelled")],
    }));
    toast.success("Campaign cancelled");
  };

  const addCreator = (poolId: string) => {
    const pool = CREATOR_POOL.find((p) => p.id === poolId);
    if (!pool) return;
    setState((prev) => ({
      ...prev,
      creators: [
        ...prev.creators,
        { ...pool, approved: false, released: false, selfBilled: "pending" },
      ],
      events: [...prev.events, event(`Added ${pool.name} to the campaign`)],
    }));
  };

  const removeCreator = (id: string) => {
    setState((prev) => {
      const name = prev.creators.find((c) => c.id === id)?.name ?? "creator";
      return {
        ...prev,
        creators: prev.creators.filter((c) => c.id !== id),
        events: [...prev.events, event(`Removed ${name} from the campaign`)],
      };
    });
  };

  const applyPreset = (id: string) => {
    setPreset(id);
    const found = PRESETS.find((p) => p.id === id);
    setState(buildInitialState(found?.initial ?? initial));
    setReleasingIds([]);
    setFlashIds([]);
  };

  const action = deriveNextAction(state);

  return (
    <MotionConfig reducedMotion="user">
      <div className="container mx-auto space-y-6 pb-16">
        <DetailHeader
          name={state.name || "Untitled campaign"}
          status={state.status}
          showAvatar={false}
          subtitle={
            <>
              <span>{BRAND_NAME}</span>
              <span className="text-muted-foreground">·</span>
              <span>Created {formatDate(CREATED_AT)}</span>
            </>
          }
          actions={
            state.status === "active" && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label="Campaign actions"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setCancelOpen(true)}
                  >
                    Cancel campaign
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )
          }
        />

        <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel this campaign?</AlertDialogTitle>
              <AlertDialogDescription>
                The brand invoice will be voided (or deleted if still a draft)
                and any pending creator payouts removed. A paid invoice must be
                refunded in Stripe first. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep campaign</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={cancel}>
                Cancel campaign
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {state.status !== "draft" && (
          <MoneyStrip state={state} releasingIds={releasingIds} />
        )}

        <NextActionCard
          state={state}
          action={action}
          releasing={releasingIds.length > 0}
          onActivate={activate}
          onFinalize={finalize}
          onRetryInvoice={recreateInvoice}
          onRecreateInvoice={recreateInvoice}
          onRetrySelfBilled={retrySelfBilled}
          onApprove={approve}
          onRelease={release}
          onSimulatePayment={simulatePayment}
          onCancelDraft={cancel}
        />

        {state.status === "draft" ? (
          <DraftEditor
            state={state}
            onPatch={(patch) => setState((prev) => ({ ...prev, ...patch }))}
            onPatchCreator={(id, patch) =>
              setState((prev) => ({
                ...prev,
                creators: patchCreators(prev, [id], patch),
              }))
            }
            onAddCreator={addCreator}
            onRemoveCreator={removeCreator}
          />
        ) : (
          <SettlementTable
            state={state}
            releasingIds={releasingIds}
            flashIds={flashIds}
            onApprove={approve}
            onUnapprove={unapprove}
            onRelease={release}
            onRetrySelfBilled={retrySelfBilled}
            onEditBrief={(id, brief) =>
              setState((prev) => ({
                ...prev,
                creators: patchCreators(prev, [id], { brief }),
                events: [
                  ...prev.events,
                  event(
                    `Updated ${prev.creators.find((c) => c.id === id)?.name}'s deliverable brief`,
                  ),
                ],
              }))
            }
          />
        )}

        {state.status !== "draft" && <ActivityLog events={state.events} />}
      </div>

      <div className="fixed bottom-6 right-6 z-50">
        <Popover>
          <PopoverTrigger asChild>
            <Button size="sm" className="shadow-lg">
              <FlaskConical className="size-4" />
              V2 prototype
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
                <p className="text-sm font-medium">Settlement redesign</p>
                <p className="text-xs text-muted-foreground">
                  All state is in-memory. Buttons simulate the real flow.
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => applyPreset(preset)}
              >
                <RotateCcw className="size-3.5" />
                Reset
              </Button>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">
                Jump to state
              </Label>
              <Select value={preset} onValueChange={applyPreset}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Pick a scenario" />
                </SelectTrigger>
                <SelectContent>
                  {PRESETS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label
                htmlFor="fail-self-billed"
                className="text-xs text-muted-foreground"
              >
                Fail next self-billed invoice
              </Label>
              <Switch
                id="fail-self-billed"
                checked={failSelfBilled}
                onCheckedChange={setFailSelfBilled}
              />
            </div>
            <p className="border-t pt-3 text-xs text-muted-foreground">
              Comparing designs?{" "}
              <Link
                href="/admin/campaigns/mock"
                className="text-foreground underline-offset-4 hover:underline"
              >
                Open the current UI
              </Link>
              .
            </p>
          </PopoverContent>
        </Popover>
      </div>
    </MotionConfig>
  );
}
