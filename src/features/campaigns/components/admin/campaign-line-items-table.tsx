"use client";

import { Plus, Trash2, Users } from "lucide-react";
import {
  type Control,
  Controller,
  type FieldArrayWithId,
  type FieldValues,
  type UseFieldArrayAppend,
  type UseFieldArrayRemove,
  useWatch,
} from "react-hook-form";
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { getCurrencySymbol } from "@/config/currencies";
import type { ChannelPlatform } from "@/generated/prisma/enums";

export interface CampaignTableCreator {
  id: string;
  name: string;
  currency: string;
  primaryChannel: {
    platform: ChannelPlatform;
    handle: string;
    followerCount: number | null;
  } | null;
}

export interface LineItemFormValue {
  id?: string;
  description?: string;
  amount: number;
  creatorId: string;
}

interface CampaignLineItemsFormShape {
  lineItems: LineItemFormValue[];
  platformFeeAmount: number;
}

interface EditableProps {
  // The shared table is reused by create + edit forms that extend different
  // schemas. Callers cast their typed `form.control` to `Control<FieldValues>`
  // — the table only reads `lineItems` and `platformFeeAmount`, which both
  // parents are responsible for declaring at those paths.
  control: Control<FieldValues>;
  // biome-ignore lint/suspicious/noExplicitAny: lineItems shape differs per parent form; only the table cares about the row structure.
  fields: FieldArrayWithId<any, "lineItems", "id">[];
  // biome-ignore lint/suspicious/noExplicitAny: see above
  append: UseFieldArrayAppend<any, "lineItems">;
  remove: UseFieldArrayRemove;
  creators: CampaignTableCreator[];
  campaignCurrency: string;
  /** Map of target currency -> rate, with base = campaignCurrency. */
  fxRates: Record<string, number> | null;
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

function formatMoneyCents(cents: number, currencyCode: string): string {
  return formatMoney(cents / 100, currencyCode);
}

function estimatePayoutMajor(
  amountMajor: number,
  targetCurrency: string,
  baseCurrency: string,
  fxRates: Record<string, number> | null,
): number | null {
  if (targetCurrency === baseCurrency) return amountMajor;
  if (!fxRates) return null;
  const rate = fxRates[targetCurrency.toUpperCase()];
  if (!rate) return null;
  return amountMajor * rate;
}

function ChannelCell({ creator }: { creator: CampaignTableCreator | null }) {
  if (!creator?.primaryChannel) {
    return <span className="text-muted-foreground">—</span>;
  }
  const ch = creator.primaryChannel;
  return (
    <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
      <PlatformIcon platform={ch.platform} size={14} />
      <span
        className="truncate text-foreground"
        title={`${ch.handle} . ${PLATFORM_LABELS[ch.platform]}`}
      >
        {ch.handle}
      </span>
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
  if (targetCurrency === baseCurrency) {
    return <span className="text-muted-foreground/60">—</span>;
  }
  const estimate = estimatePayoutMajor(
    amount,
    targetCurrency,
    baseCurrency,
    fxRates,
  );
  if (estimate === null) {
    return <span className="text-muted-foreground/60">—</span>;
  }
  return (
    <span className="text-muted-foreground tabular-nums">
      ~ {formatMoney(estimate, targetCurrency)}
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
      <th className="px-3 py-2 text-left font-semibold">CREATOR</th>
      <th className="px-3 py-2 text-left font-semibold">DESCRIPTION</th>
      <th className="px-3 py-2 text-left font-semibold">PRIMARY CHANNEL</th>
      <th className="px-3 py-2 text-right font-semibold">PAYOUT</th>
      <th className="px-3 py-2 text-right font-semibold">EST. PAYOUT</th>
      <th />
    </tr>
  </thead>
);

export function CampaignLineItemsTableEditable({
  control,
  fields,
  append,
  remove,
  creators,
  campaignCurrency,
  fxRates,
}: EditableProps) {
  const lineItemsValue =
    (useWatch({ control, name: "lineItems" }) as
      | LineItemFormValue[]
      | undefined) ?? [];
  const platformFeeValue =
    (useWatch({ control, name: "platformFeeAmount" }) as number | undefined) ??
    0;

  const subtotal = lineItemsValue.reduce(
    (sum, li) => sum + (Number(li.amount) || 0),
    0,
  );
  const total = subtotal + (Number(platformFeeValue) || 0);
  const currencySymbol = getCurrencySymbol(campaignCurrency);

  if (fields.length === 0) {
    return (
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
          variant="outline"
          className="mt-4"
          onClick={() => append({ description: "", amount: 0, creatorId: "" })}
        >
          <Plus className="size-3.5" />
          Add first creator
        </Button>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        {COL_GROUP}
        {TABLE_HEAD}
        <tbody>
          {fields.map((row, index) => {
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
                        itemToStringLabel={(c: CampaignTableCreator) => c.name}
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
                  <div className="flex justify-end">
                    <Controller
                      control={control}
                      name={`lineItems.${index}.amount`}
                      render={({ field }) => (
                        <InputGroup className="w-auto">
                          <InputGroupAddon>{currencySymbol}</InputGroupAddon>
                          <InputGroupInput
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
                            className="min-w-12 text-right text-sm [field-sizing:content]"
                          />
                        </InputGroup>
                      )}
                    />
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
                    <span className="text-muted-foreground/60">—</span>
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
          })}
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
                Add line item
              </Button>
            </td>
          </tr>
        </tbody>
        <tfoot className="border-t">
          <tr className="border-b">
            <td colSpan={3} className="px-3 py-2.5 text-muted-foreground">
              Subtotal
            </td>
            <td className="py-2.5 pr-3 text-right font-medium tabular-nums">
              {formatMoney(subtotal, campaignCurrency)}
            </td>
            <td />
            <td />
          </tr>
          <tr className="border-b">
            <td colSpan={3} className="px-3 py-2.5">
              Platform fee
            </td>
            <td className="py-2 pr-3 align-middle">
              <div className="flex justify-end">
                <Controller
                  control={control}
                  name="platformFeeAmount"
                  render={({ field }) => (
                    <InputGroup className="w-auto">
                      <InputGroupAddon>{currencySymbol}</InputGroupAddon>
                      <InputGroupInput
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
                        className="min-w-12 text-right text-sm [field-sizing:content]"
                      />
                    </InputGroup>
                  )}
                />
              </div>
            </td>
            <td />
            <td />
          </tr>
          <tr>
            <td colSpan={3} className="px-3 py-2.5 font-medium">
              Total
            </td>
            <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
              {formatMoney(total, campaignCurrency)}
            </td>
            <td />
            <td />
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
}

interface PreviewProps {
  rows: LineItemPreviewRow[];
  campaignCurrency: string;
  /** Cents in campaign currency. */
  platformFeeAmountCents: number;
}

export function CampaignLineItemsTablePreview({
  rows,
  campaignCurrency,
  platformFeeAmountCents,
}: PreviewProps) {
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border py-10 text-center text-sm text-muted-foreground">
        No line items.
      </div>
    );
  }

  const subtotalCents = rows.reduce((sum, r) => sum + r.amountCents, 0);
  const totalCents = subtotalCents + platformFeeAmountCents;

  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        {COL_GROUP}
        {TABLE_HEAD}
        <tbody>
          {rows.map((row) => {
            const sameCurrency = row.creator.currency === campaignCurrency;
            return (
              <tr key={row.id} className="border-b last:border-b-0">
                <td className="px-3 py-3 align-middle">
                  <span className="text-sm">{row.creator.name}</span>
                </td>
                <td className="px-3 py-3 align-middle text-muted-foreground">
                  {row.description || (
                    <span className="text-muted-foreground/60">—</span>
                  )}
                </td>
                <td className="px-3 py-3 align-middle">
                  <ChannelCell
                    creator={{
                      id: "",
                      name: row.creator.name,
                      currency: row.creator.currency,
                      primaryChannel: row.creator.primaryChannel,
                    }}
                  />
                </td>
                <td className="px-3 py-3 text-right align-middle font-mono tabular-nums">
                  {formatMoneyCents(row.amountCents, campaignCurrency)}
                </td>
                <td className="px-3 py-3 text-right align-middle text-xs">
                  {sameCurrency || row.estimatedAmountCents === null ? (
                    <span className="text-muted-foreground/60">—</span>
                  ) : (
                    <span className="text-muted-foreground tabular-nums">
                      ~{" "}
                      {formatMoneyCents(
                        row.estimatedAmountCents,
                        row.creator.currency,
                      )}
                    </span>
                  )}
                </td>
                <td />
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t">
          <tr className="border-b">
            <td colSpan={3} className="px-3 py-2.5 text-muted-foreground">
              Subtotal
            </td>
            <td className="py-2.5 pr-3 text-right font-medium tabular-nums">
              {formatMoneyCents(subtotalCents, campaignCurrency)}
            </td>
            <td />
            <td />
          </tr>
          <tr className="border-b">
            <td colSpan={3} className="px-3 py-2.5">
              Platform fee
            </td>
            <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
              {formatMoneyCents(platformFeeAmountCents, campaignCurrency)}
            </td>
            <td />
            <td />
          </tr>
          <tr>
            <td colSpan={3} className="px-3 py-2.5 font-medium">
              Total
            </td>
            <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
              {formatMoneyCents(totalCents, campaignCurrency)}
            </td>
            <td />
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
