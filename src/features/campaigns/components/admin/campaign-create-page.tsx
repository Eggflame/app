"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowUpRight,
  Loader2,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import * as React from "react";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
} from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  StickyFooter,
  StickyFooterStatus,
} from "@/components/ui/sticky-footer";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { adminCreateCampaignAction } from "@/features/campaigns/actions";
import { createCampaignSchema } from "@/features/campaigns/schema";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { useLocalStorageDraft } from "@/hooks/use-localstorage-draft";
import { getCurrencySymbol } from "@/lib/currencies";
import { cn } from "@/lib/utils";
import type { ChannelPlatform } from "@/generated/prisma/enums";

const DRAFT_KEY = "eggflame:draft:campaign-new";

type Address = {
  line1: string;
  line2?: string | null;
  city: string;
  state?: string | null;
  postalCode: string;
  country: string;
} | null;

export interface CampaignCreateBrand {
  id: string;
  name: string;
  slug: string;
  currency: string;
  stripeCustomerId: string | null;
  taxId: string | null;
  billingAddress: Address;
}

export interface CampaignCreateCreator {
  id: string;
  name: string;
  primaryChannel: {
    platform: ChannelPlatform;
    handle: string;
    followerCount: number | null;
  } | null;
}

const formSchema = createCampaignSchema.extend({
  brandId: z.string().min(1, "Brand is required"),
  brief: z.string(),
  referenceId: z.string(),
  status: z.enum(["draft", "active"]),
  platformFeeAmount: z.number().min(0),
  lineItems: z.array(
    z.object({
      description: z.string(),
      amount: z.number(),
      creatorId: z.string(),
    }),
  ),
});

type FormValues = z.infer<typeof formSchema>;

function emptyDefaults(): FormValues {
  return {
    name: "",
    brief: "",
    referenceId: "",
    brandId: "",
    status: "draft",
    platformFeeAmount: 0,
    lineItems: [],
  };
}

function formatTimeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function formatMoney(amount: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currencyCode,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${getCurrencySymbol(currencyCode)} ${amount.toFixed(2)}`;
  }
}

function formatFollowers(count: number | null | undefined): string {
  if (typeof count !== "number") return "—";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${Math.round(count / 1_000)}K`;
  return count.toLocaleString();
}

interface CampaignCreatePageProps {
  brands: CampaignCreateBrand[];
  creators: CampaignCreateCreator[];
}

export function CampaignCreatePage({
  brands,
  creators,
}: CampaignCreatePageProps) {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [showBrief, setShowBrief] = React.useState(false);
  const [editingRef, setEditingRef] = React.useState(false);
  const [pendingBrandSwap, setPendingBrandSwap] = React.useState<{
    brandId: string;
    fromCurrency: string;
    toCurrency: string;
  } | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: emptyDefaults(),
    mode: "onBlur",
  });

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: "lineItems",
  });

  const draft = useLocalStorageDraft<FormValues>({ key: DRAFT_KEY });
  const hasRestoredRef = React.useRef(false);
  const hasSubmittedRef = React.useRef(false);

  React.useEffect(() => {
    if (hasRestoredRef.current) return;
    hasRestoredRef.current = true;
    const restored = draft.restore();
    if (restored) {
      form.reset(restored.value, { keepDirty: true });
      if (restored.value.brief) setShowBrief(true);
      toast.success("Restored your unsaved campaign", {
        description: `From ${formatTimeAgo(restored.savedAt)} — saved locally on this device.`,
        action: {
          label: "Discard",
          onClick: () => {
            draft.clear();
            form.reset(emptyDefaults());
            setShowBrief(false);
          },
        },
      });
    }
  }, [draft, form]);

  const watched = useWatch({ control: form.control });
  React.useEffect(() => {
    if (!form.formState.isDirty) return;
    draft.save(form.getValues());
  }, [watched, draft, form]);

  useDirtyGuard(form.formState.isDirty && !hasSubmittedRef.current);

  const brandId = form.watch("brandId");
  const status = form.watch("status");
  const lineItemsValue = form.watch("lineItems");
  const platformFeeValue = form.watch("platformFeeAmount") ?? 0;

  const selectedBrand = React.useMemo(
    () => brands.find((b) => b.id === brandId) ?? null,
    [brands, brandId],
  );
  const currency = selectedBrand?.currency ?? "USD";
  const currencySymbol = getCurrencySymbol(currency);

  const subtotal = React.useMemo(
    () => lineItemsValue.reduce((sum, li) => sum + (Number(li.amount) || 0), 0),
    [lineItemsValue],
  );
  const total = subtotal + (Number(platformFeeValue) || 0);

  const { execute, status: actionStatus } = useAction(
    adminCreateCampaignAction,
    {
      onSuccess: ({ data }) => {
        hasSubmittedRef.current = true;
        draft.clear();
        toast.success(
          status === "active" ? "Campaign created and activated" : "Campaign saved as draft",
        );
        const id = data?.campaign?.id;
        if (id) {
          router.push(`/admin/campaigns/${id}`);
        } else {
          router.push("/admin/campaigns");
        }
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to create campaign");
      },
    },
  );

  const isPending = actionStatus === "executing";

  // Validation gates per Q4: draft = name + brand; activate adds ≥1 valid line item.
  const draftReady =
    form.watch("name").length >= 1 && Boolean(brandId);
  const allLineItemsValid =
    lineItemsValue.length > 0 &&
    lineItemsValue.every(
      (li) => li.description.trim() !== "" && li.amount > 0 && li.creatorId,
    );
  const activateReady = draftReady && allLineItemsValid;
  const ready = status === "active" ? activateReady : draftReady;

  const readinessMessage = React.useMemo(() => {
    if (status !== "active") {
      return draftReady
        ? "Saved as a draft — no invoice issued, no creator payouts."
        : "Add a name and pick a brand to save as draft.";
    }
    if (!brandId) return "Pick a brand to activate.";
    if (lineItemsValue.length === 0)
      return "Add at least one line item to activate.";
    if (!allLineItemsValid) {
      const broken = lineItemsValue.filter(
        (li) => !li.description.trim() || li.amount <= 0 || !li.creatorId,
      ).length;
      return `Resolve ${broken} line item issue${broken === 1 ? "" : "s"} to activate.`;
    }
    return `Will issue a Stripe invoice to ${selectedBrand?.name ?? "—"} for ${formatMoney(
      total,
      currency,
    )}.`;
  }, [
    status,
    draftReady,
    brandId,
    lineItemsValue,
    allLineItemsValid,
    selectedBrand,
    total,
    currency,
  ]);

  function onSubmit(values: FormValues) {
    execute({
      brandId: values.brandId,
      name: values.name,
      brief: values.brief || undefined,
      referenceId: values.referenceId || undefined,
      status: values.status,
      platformFeeAmount: values.platformFeeAmount,
      lineItems: values.lineItems.length
        ? values.lineItems.map((li) => ({
            description: li.description,
            amount: li.amount,
            creatorId: li.creatorId,
          }))
        : undefined,
    });
  }

  function handleDiscard() {
    draft.clear();
    setDiscardOpen(false);
    router.push("/admin/campaigns");
  }

  function handleBrandChange(nextBrandId: string) {
    const next = brands.find((b) => b.id === nextBrandId);
    if (!next) return;
    if (
      selectedBrand &&
      next.currency !== selectedBrand.currency &&
      lineItemsValue.length > 0
    ) {
      setPendingBrandSwap({
        brandId: nextBrandId,
        fromCurrency: selectedBrand.currency,
        toCurrency: next.currency,
      });
      return;
    }
    form.setValue("brandId", nextBrandId, { shouldDirty: true });
  }

  function confirmBrandSwap() {
    if (!pendingBrandSwap) return;
    form.setValue("brandId", pendingBrandSwap.brandId, { shouldDirty: true });
    replace([]);
    setPendingBrandSwap(null);
    toast.success(
      `Line items cleared because the new brand uses ${pendingBrandSwap.toCurrency}.`,
    );
  }

  return (
    <div className="container mx-auto max-w-5xl pb-32">
      <Link
        href="/admin/campaigns"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Campaigns
      </Link>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-8">
        {/* Header */}
        <div className="space-y-2">
          <Controller
            control={form.control}
            name="name"
            render={({ field }) => (
              <input
                {...field}
                placeholder="Untitled campaign"
                aria-label="Campaign name"
                className="w-full bg-transparent border-0 outline-none placeholder:text-muted-foreground/40 font-[family-name:var(--font-brand),var(--font-sans),system-ui] text-3xl font-semibold tracking-[-0.03em] leading-[1.1]"
              />
            )}
          />
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <Badge variant="secondary" className="gap-1.5">
              <span className="size-1.5 rounded-full bg-orange-500" />
              draft
            </Badge>
            <span>
              created{" "}
              {new Date().toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
            <span>·</span>
            <ReferenceIdField
              editing={editingRef}
              setEditing={setEditingRef}
              control={form.control}
            />
          </div>
          {/* Brief */}
          <Controller
            control={form.control}
            name="brief"
            render={({ field }) => (
              <div className="pt-2">
                {showBrief || field.value ? (
                  <Textarea
                    {...field}
                    placeholder="Add a brief…"
                    className="min-h-[60px] resize-none border-0 px-0 shadow-none focus-visible:ring-0 dark:bg-transparent text-sm"
                    autoFocus={showBrief && !field.value}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowBrief(true)}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    + Add a brief…
                  </button>
                )}
              </div>
            )}
          />
        </div>

        {/* BRAND */}
        <section className="space-y-3 border-t pt-6">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-foreground font-[family-name:var(--font-sans)]">
                BRAND
              </p>
              <p className="text-xs text-muted-foreground">
                Pick the customer for this campaign
              </p>
            </div>
            {selectedBrand ? (
              <Link
                href={`/admin/brands/${selectedBrand.id}`}
                target="_blank"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                View brand
                <ArrowUpRight className="size-3.5" />
              </Link>
            ) : null}
          </div>

          {brands.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center">
              <p className="text-sm font-medium">No brands yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Create one to start a campaign{" "}
                <Link
                  href="/admin/brands/new"
                  className="text-foreground underline underline-offset-2"
                >
                  →
                </Link>
              </p>
            </div>
          ) : !selectedBrand ? (
            <Controller
              control={form.control}
              name="brandId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={handleBrandChange}>
                  <SelectTrigger className="h-11 text-sm">
                    <SelectValue placeholder="Select a brand…" />
                  </SelectTrigger>
                  <SelectContent>
                    {brands.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        <span className="font-medium">{b.name}</span>
                        <span className="ml-2 text-muted-foreground text-xs">
                          {b.currency}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          ) : (
            <div className="rounded-lg border bg-muted/20 p-4">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                    BRAND
                  </p>
                  <p className="font-medium text-sm">{selectedBrand.name}</p>
                  <p className="text-xs text-muted-foreground font-mono">
                    {selectedBrand.slug}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      form.setValue("brandId", "", { shouldDirty: true });
                      replace([]);
                    }}
                    className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    Change brand
                  </button>
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                    BILLING ADDRESS
                  </p>
                  {selectedBrand.billingAddress ? (
                    <div className="text-sm space-y-0.5">
                      <p>{selectedBrand.billingAddress.line1}</p>
                      {selectedBrand.billingAddress.line2 ? (
                        <p>{selectedBrand.billingAddress.line2}</p>
                      ) : null}
                      <p>
                        {selectedBrand.billingAddress.city},{" "}
                        {selectedBrand.billingAddress.state
                          ? `${selectedBrand.billingAddress.state} `
                          : ""}
                        {selectedBrand.billingAddress.postalCode}
                      </p>
                      <p>{selectedBrand.billingAddress.country}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-destructive/80">
                      No billing address
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                    TAX · STRIPE CUSTOMER
                  </p>
                  {selectedBrand.taxId ? (
                    <p className="text-sm">{selectedBrand.taxId}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">No tax ID</p>
                  )}
                  {selectedBrand.stripeCustomerId ? (
                    <p className="text-xs text-muted-foreground font-mono">
                      {selectedBrand.stripeCustomerId}
                    </p>
                  ) : null}
                  <Badge
                    variant="secondary"
                    className="bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/10"
                  >
                    CURRENCY LOCKED TO {selectedBrand.currency}
                  </Badge>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* LINE ITEMS */}
        <section className="space-y-3 border-t pt-6">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-foreground font-[family-name:var(--font-sans)]">
                LINE ITEMS
              </p>
              <p className="text-xs text-muted-foreground">
                {selectedBrand
                  ? "One row per creator engagement"
                  : "Pick a brand first"}
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {fields.length} engagement{fields.length === 1 ? "" : "s"}
            </p>
          </div>

          {!selectedBrand ? (
            <div className="rounded-lg border border-dashed py-10 text-center">
              <p className="text-sm font-medium">No line items yet</p>
              <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
                Pick a brand above — currency and tax info come from the brand
                record, so line items unlock once that&apos;s set.
              </p>
            </div>
          ) : fields.length === 0 ? (
            <div className="rounded-lg border py-12 text-center">
              <Users className="mx-auto size-5 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">
                No creators on this campaign yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Add a creator to set their channel and payout.
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-4"
                onClick={() =>
                  append({ description: "", amount: 0, creatorId: "" })
                }
              >
                <Plus className="size-3.5" />
                Add first creator
              </Button>
            </div>
          ) : (
            <div className="rounded-lg border">
              <div className="grid grid-cols-[1.4fr_1.4fr_120px_180px_40px] gap-3 border-b px-3 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground font-[family-name:var(--font-sans)]">
                <span>CREATOR</span>
                <span>PRIMARY CHANNEL</span>
                <span className="text-right">FOLLOWERS</span>
                <span className="text-right">PAYOUT ({currency})</span>
                <span />
              </div>

              {fields.map((row, index) => {
                const liCreatorId = lineItemsValue[index]?.creatorId;
                const liCreator = creators.find((c) => c.id === liCreatorId);
                return (
                  <div
                    key={row.id}
                    className="grid grid-cols-[1.4fr_1.4fr_120px_180px_40px] items-center gap-3 px-3 py-2 border-b last:border-b-0"
                  >
                    <Controller
                      control={form.control}
                      name={`lineItems.${index}.creatorId`}
                      render={({ field }) => (
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger className="h-9 text-sm">
                            <SelectValue placeholder="Select creator" />
                          </SelectTrigger>
                          <SelectContent>
                            {creators.length === 0 ? (
                              <div className="px-2 py-3 text-xs text-muted-foreground">
                                No verified creators yet —{" "}
                                <Link
                                  href="/admin/creators"
                                  className="underline underline-offset-2"
                                >
                                  manage creators
                                </Link>
                              </div>
                            ) : (
                              creators.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.name}
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      {liCreator?.primaryChannel ? (
                        <>
                          <PlatformIcon
                            platform={liCreator.primaryChannel.platform}
                            size={14}
                          />
                          <span className="text-foreground">
                            {liCreator.primaryChannel.handle}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ·{" "}
                            {
                              PLATFORM_LABELS[
                                liCreator.primaryChannel.platform
                              ]
                            }
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </div>
                    <div className="text-sm text-right text-muted-foreground">
                      {liCreator?.primaryChannel
                        ? formatFollowers(
                            liCreator.primaryChannel.followerCount,
                          )
                        : "—"}
                    </div>
                    <Controller
                      control={form.control}
                      name={`lineItems.${index}.amount`}
                      render={({ field }) => (
                        <div className="relative">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                            {currencySymbol}
                          </span>
                          <Input
                            type="number"
                            value={field.value || ""}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === ""
                                  ? 0
                                  : Number(e.target.value),
                              )
                            }
                            onBlur={field.onBlur}
                            name={field.name}
                            ref={field.ref}
                            placeholder="0.00"
                            className="h-9 pl-7 pr-12 text-sm text-right"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                            {currency}
                          </span>
                        </div>
                      )}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => remove(index)}
                      aria-label="Remove line item"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                );
              })}

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-center rounded-none rounded-b-md text-xs text-muted-foreground hover:bg-muted/50"
                onClick={() =>
                  append({ description: "", amount: 0, creatorId: "" })
                }
              >
                <Plus className="size-3.5" />
                Add line item
              </Button>
            </div>
          )}

          {/* Totals footer — always visible once a brand is picked */}
          {selectedBrand ? (
            <div className="rounded-lg border">
              <div className="flex items-center justify-between px-3 py-2.5 border-b">
                <p className="text-sm">
                  Subtotal —{" "}
                  <span className="text-muted-foreground">
                    {fields.length} creator{fields.length === 1 ? "" : "s"}
                  </span>
                </p>
                <p className="text-sm font-medium">
                  {formatMoney(subtotal, currency)}
                </p>
              </div>
              <div className="flex items-center justify-between px-3 py-2.5 border-b">
                <p className="text-sm">
                  Platform fee{" "}
                  <span className="text-xs text-muted-foreground">
                    (Eggflame service charge)
                  </span>
                </p>
                <Controller
                  control={form.control}
                  name="platformFeeAmount"
                  render={({ field }) => (
                    <div className="relative w-48">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                        {currencySymbol}
                      </span>
                      <Input
                        type="number"
                        value={field.value || ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value === "" ? 0 : Number(e.target.value),
                          )
                        }
                        onBlur={field.onBlur}
                        name={field.name}
                        ref={field.ref}
                        placeholder="0.00"
                        className="h-9 pl-7 pr-12 text-sm text-right"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                        {currency}
                      </span>
                    </div>
                  )}
                />
              </div>
              <div className="flex items-center justify-between px-3 py-2.5">
                <p className="text-sm font-medium">
                  Total — billed to {selectedBrand.name}
                </p>
                <p className="text-sm font-semibold">
                  {formatMoney(total, currency)} {currency}
                </p>
              </div>
            </div>
          ) : null}
        </section>

        <StickyFooter>
          <StickyFooterStatus
            saved={form.formState.isDirty}
            message={readinessMessage}
          />
          <div className="flex items-center gap-3">
            <Controller
              control={form.control}
              name="status"
              render={({ field }) => (
                <label
                  className={cn(
                    "flex items-center gap-2 text-sm",
                    !brandId && "opacity-60",
                  )}
                >
                  <Switch
                    checked={field.value === "active"}
                    onCheckedChange={(checked) =>
                      field.onChange(checked ? "active" : "draft")
                    }
                  />
                  <span>Activate on save</span>
                </label>
              )}
            />
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (form.formState.isDirty) {
                  setDiscardOpen(true);
                } else {
                  router.push("/admin/campaigns");
                }
              }}
            >
              Discard
            </Button>
            <Button type="submit" disabled={!ready || isPending}>
              {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              {status === "active" ? "Create campaign" : "Save draft"}
            </Button>
          </div>
        </StickyFooter>
      </form>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes haven&apos;t been saved. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={handleDiscard}>
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingBrandSwap !== null}
        onOpenChange={(o) => !o && setPendingBrandSwap(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Switch brand to{" "}
              {brands.find((b) => b.id === pendingBrandSwap?.brandId)?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The new brand uses {pendingBrandSwap?.toCurrency}, but your{" "}
              {fields.length} line item{fields.length === 1 ? " is" : "s are"}{" "}
              priced in {pendingBrandSwap?.fromCurrency}. They will be cleared.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmBrandSwap}>
              Switch brand
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ReferenceIdField({
  editing,
  setEditing,
  control,
}: {
  editing: boolean;
  setEditing: (b: boolean) => void;
  control: ReturnType<typeof useForm<FormValues>>["control"];
}) {
  return (
    <Controller
      control={control}
      name="referenceId"
      render={({ field }) =>
        editing ? (
          <input
            {...field}
            placeholder="PO-123"
            autoFocus
            onBlur={() => setEditing(false)}
            className="w-32 bg-transparent border-0 outline-none text-xs font-mono text-foreground placeholder:text-muted-foreground/40"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-mono hover:text-foreground"
          >
            Ref: {field.value ? field.value : "—"}
          </button>
        )
      }
    />
  );
}
