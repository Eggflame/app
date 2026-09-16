"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  type Control,
  Controller,
  type FieldArrayWithId,
  type FieldValues,
  type UseFieldArrayAppend,
  type UseFieldArrayRemove,
  useWatch,
} from "react-hook-form";
import { ChannelHandleLink } from "@/components/shared/channel-handle-link";
import { MoneyInputController } from "@/components/shared/money-input";
import { Placeholder } from "@/components/shared/placeholder";
import {
  PLATFORM_LABELS,
  PlatformIcon,
} from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { getCurrencySymbol } from "@/config/currencies";
import type { BrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  campaignInvoiceTotals,
  grossCents,
  NL_VAT_RATE_PERCENT,
  vatCents,
} from "@/features/campaigns/invoice-totals";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { formatCurrency } from "@/lib/format";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import { toCents } from "@/lib/money";

export interface CampaignTableCreator {
  id: string;
  name: string;
  currency: string;
  vatTreatment: VatTreatment;
  primaryChannel: {
    platform: ChannelPlatform;
    handle: string;
    url: string | null;
    followerCount: number | null;
  } | null;
}

export interface LineItemFormValue {
  id?: string;
  description?: string;
  amount: number;
  creatorId: string;
}

interface EditableProps<T extends FieldValues> {
  // Only `control` is generic: that is what callers were casting before. It
  // accepts any parent's typed `form.control` with no cast at the call site.
  control: Control<T>;
  fields: FieldArrayWithId<FieldValues, "lineItems", "id">[];
  // `append` is contravariant in its value type and the two parent forms have
  // incompatible line-item elements (create requires `description`, edit makes
  // it optional), so it can't be expressed generically. The table only appends
  // a blank row, so `any` is the pragmatic boundary here.
  // biome-ignore lint/suspicious/noExplicitAny: see note above
  append: UseFieldArrayAppend<any, "lineItems">;
  remove: UseFieldArrayRemove;
  creators: CampaignTableCreator[];
  campaignCurrency: string;
  /** Map of target currency -> rate, with base = campaignCurrency. */
  fxRates: Record<string, number> | null;
  brandVatTreatment: BrandVatTreatment;
}

function ChannelCell({ creator }: { creator: CampaignTableCreator | null }) {
  if (!creator?.primaryChannel) {
    return <Placeholder tone="muted" />;
  }
  const ch = creator.primaryChannel;
  return (
    <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
      <PlatformIcon platform={ch.platform} size={14} />
      <ChannelHandleLink
        platform={ch.platform}
        handle={ch.handle}
        url={ch.url}
        className="truncate text-foreground"
        title={`${ch.handle} . ${PLATFORM_LABELS[ch.platform]}`}
      />
    </div>
  );
}

function EstimateCell({
  amount,
  targetCurrency,
  baseCurrency,
  fxRates,
}: {
  amount: number;
  targetCurrency: string;
  baseCurrency: string;
  fxRates: Record<string, number> | null;
}) {
  const estimateCents = estimateInCreatorCurrency(
    toCents(amount),
    baseCurrency,
    targetCurrency,
    fxRates?.[targetCurrency.toUpperCase()] ?? null,
  );
  if (estimateCents === null) {
    return <Placeholder tone="faint" />;
  }
  return (
    <span className="text-muted-foreground tabular-nums">
      ~ {formatCurrency(estimateCents, targetCurrency)}
    </span>
  );
}

const COL_GROUP = (
  <colgroup>
    <col className="w-[22%]" />
    <col className="w-[28%]" />
    <col className="w-[18%]" />
    <col className="w-[140px]" />
    <col className="w-[140px]" />
    <col className="w-10" />
  </colgroup>
);

const TABLE_HEAD = (
  <thead className="border-b font-[family-name:var(--font-sans)] text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
    <tr>
      <th className="px-3 py-2 text-left font-semibold">
        CREATOR
        <span aria-hidden="true" className="text-muted-foreground/70">
          *
        </span>
      </th>
      <th className="px-3 py-2 text-left font-semibold">DELIVERABLE</th>
      <th className="px-3 py-2 text-left font-semibold">PRIMARY CHANNEL</th>
      <th className="px-3 py-2 text-right font-semibold">
        PAYOUT
        <span aria-hidden="true" className="text-muted-foreground/70">
          *
        </span>
      </th>
      <th className="px-3 py-2 text-right font-semibold">EST. PAYOUT</th>
      <th>
        <span className="sr-only">Actions</span>
      </th>
    </tr>
  </thead>
);

export function CampaignLineItemsTableEditable<T extends FieldValues>(
  props: EditableProps<T>,
) {
  // react-hook-form's `Control` and field-array types are invariant, so a table
  // shared by the create + edit forms (which extend different schemas) can't
  // stay generic internally without a cast. The generic props above keep every
  // call site fully typed and cast-free; we erase to `FieldValues` exactly once
  // here, and only ever touch the `lineItems` / `platformFeeAmount` paths both
  // parent forms are responsible for declaring.
  const {
    control,
    fields,
    append,
    remove,
    creators,
    campaignCurrency,
    fxRates,
    brandVatTreatment,
  } = props as unknown as EditableProps<FieldValues>;

  const lineItemsValue =
    (useWatch({ control, name: "lineItems" }) as
      | LineItemFormValue[]
      | undefined) ?? [];
  const platformFeeValue =
    (useWatch({ control, name: "platformFeeAmount" }) as number | undefined) ??
    0;

  const totals = campaignInvoiceTotals({
    lines: lineItemsValue.map((li) => ({
      amountCents: toCents(Number(li.amount) || 0),
      vatTreatment:
        creators.find((c) => c.id === li.creatorId)?.vatTreatment ?? "none",
    })),
    platformFeeAmount: toCents(Number(platformFeeValue) || 0),
  });
  const brandVat = vatCents(totals.total, brandVatTreatment);
  const currencySymbol = getCurrencySymbol(campaignCurrency);

  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        {COL_GROUP}
        {TABLE_HEAD}
        <tbody>
          {fields.length === 0 ? (
            <tr>
              <td
                colSpan={6}
                className="px-3 py-6 text-center text-sm text-muted-foreground"
              >
                No creators yet
              </td>
            </tr>
          ) : (
            fields.map((row, index) => {
              const liCreatorId = lineItemsValue[index]?.creatorId;
              const liAmount = lineItemsValue[index]?.amount ?? 0;
              const liCreator =
                creators.find((c) => c.id === liCreatorId) ?? null;
              return (
                <tr key={row.id} className="border-b last:border-b-0">
                  <td className="px-3 py-2 align-middle">
                    <Controller
                      control={control}
                      name={`lineItems.${index}.creatorId`}
                      render={({ field }) => (
                        <Combobox
                          items={creators}
                          itemToStringValue={(c: CampaignTableCreator) => c.id}
                          itemToStringLabel={(c: CampaignTableCreator) =>
                            c.name
                          }
                          value={
                            creators.find((c) => c.id === field.value) ?? null
                          }
                          onValueChange={(v) =>
                            field.onChange(
                              v ? (v as CampaignTableCreator).id : "",
                            )
                          }
                        >
                          <ComboboxInput placeholder="Select creator" />
                          <ComboboxContent>
                            <ComboboxList>
                              {(c: CampaignTableCreator) => (
                                <ComboboxItem key={c.id} value={c}>
                                  {c.name}
                                </ComboboxItem>
                              )}
                            </ComboboxList>
                            <ComboboxEmpty>No creators match.</ComboboxEmpty>
                          </ComboboxContent>
                        </Combobox>
                      )}
                    />
                  </td>
                  <td className="px-3 py-2 align-middle">
                    <Controller
                      control={control}
                      name={`lineItems.${index}.description`}
                      render={({ field }) => (
                        <Input
                          {...field}
                          value={field.value ?? ""}
                          placeholder="e.g. reel + 2 stories"
                          className="h-9 text-sm"
                        />
                      )}
                    />
                  </td>
                  <td className="px-3 py-2 align-middle">
                    <ChannelCell creator={liCreator} />
                  </td>
                  <td className="py-2 pr-3 align-middle">
                    <div className="flex flex-col items-end gap-1">
                      <MoneyInputController
                        control={control}
                        name={`lineItems.${index}.amount`}
                        currencySymbol={currencySymbol}
                      />
                      {liCreator?.vatTreatment === "nl_vat" && (
                        <span className="text-xs text-muted-foreground">
                          + {NL_VAT_RATE_PERCENT}% VAT
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right align-middle text-xs">
                    {liCreator ? (
                      <EstimateCell
                        amount={liAmount}
                        targetCurrency={liCreator.currency}
                        baseCurrency={campaignCurrency}
                        fxRates={fxRates}
                      />
                    ) : (
                      <Placeholder tone="faint" />
                    )}
                  </td>
                  <td className="pr-2 align-middle">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => remove(index)}
                      aria-label="Remove line item"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              );
            })
          )}
          <tr>
            <td colSpan={6} className="border-t">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-center rounded-none text-xs text-muted-foreground hover:bg-muted/50"
                onClick={() =>
                  append({ description: "", amount: 0, creatorId: "" })
                }
              >
                <Plus className="size-3.5" />
                Add creator
              </Button>
            </td>
          </tr>
        </tbody>
        <tfoot className="border-t">
          <tr className="border-b">
            <td colSpan={3} className="px-3 py-2.5 text-muted-foreground">
              Subtotal
            </td>
            <td
              colSpan={3}
              className="py-2.5 pr-3 text-right font-medium tabular-nums"
            >
              {formatCurrency(totals.subtotal, campaignCurrency)}
            </td>
          </tr>
          {totals.creatorVat > 0 && (
            <tr className="border-b">
              <td colSpan={3} className="px-3 py-2.5 text-muted-foreground">
                Creator VAT
              </td>
              <td
                colSpan={3}
                className="py-2.5 pr-3 text-right font-medium tabular-nums"
              >
                {formatCurrency(totals.creatorVat, campaignCurrency)}
              </td>
            </tr>
          )}
          <tr className="border-b">
            <td colSpan={3} className="px-3 py-2.5">
              Platform fee
            </td>
            <td colSpan={3} className="py-2 pr-3 align-middle">
              <div className="flex justify-end">
                <MoneyInputController
                  control={control}
                  name="platformFeeAmount"
                  currencySymbol={currencySymbol}
                />
              </div>
            </td>
          </tr>
          {brandVatTreatment === "nl_vat" && (
            <tr className="border-b">
              <td colSpan={3} className="px-3 py-2.5 text-muted-foreground">
                VAT {NL_VAT_RATE_PERCENT}%
              </td>
              <td
                colSpan={3}
                className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground"
              >
                {formatCurrency(brandVat, campaignCurrency)}
              </td>
            </tr>
          )}
          <tr>
            <td colSpan={3} className="px-3 py-2.5 font-medium">
              Total
            </td>
            <td
              colSpan={3}
              className="py-2.5 pr-3 text-right font-semibold tabular-nums"
            >
              {formatCurrency(
                grossCents(totals.total, brandVatTreatment),
                campaignCurrency,
              )}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export interface LineItemPreviewRow {
  id: string;
  description: string;
  /** Cents in campaign currency. */
  amountCents: number;
  creator: {
    name: string;
    currency: string;
    primaryChannel: {
      platform: ChannelPlatform;
      handle: string;
      followerCount: number | null;
    } | null;
  };
  /** Cents in creator currency. Null when rate unavailable; ignored when creator currency matches campaign currency. */
  estimatedAmountCents: number | null;
  /** Deliverable sign-off state for the inline approve/release controls. */
  deliverable: { id: string; status: string; description: string } | null;
  /** Drives the adaptive approve copy (auto-mode approval can release immediately). */
  payoutMode: "auto" | "manual";
}
