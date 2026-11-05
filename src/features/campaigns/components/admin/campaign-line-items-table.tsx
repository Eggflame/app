"use client";

import { CornerDownRight, Plus, Trash2 } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { Fragment, useState } from "react";
import {
  type Control,
  Controller,
  type FieldArrayWithId,
  type FieldValues,
  type UseFieldArrayAppend,
  type UseFieldArrayRemove,
  useController,
  useWatch,
} from "react-hook-form";
import {
  MoneyInput,
  MoneyInputController,
} from "@/components/shared/money-input";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxSeparator,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { getCurrencySymbol } from "@/config/currencies";
import type { BrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  campaignInvoiceTotals,
  grossCents,
  lineItemsSubtotalCents,
  NL_VAT_RATE_PERCENT,
  vatCents,
} from "@/features/campaigns/invoice-totals";
import {
  DEFAULT_PLATFORM_FEE_PERCENT,
  percentFromText,
  platformFeeCents,
} from "@/features/campaigns/platform-fee";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { formatCurrency } from "@/lib/format";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import { toCents, toMajor } from "@/lib/money";
import { cn } from "@/lib/utils";

export interface CampaignTableCreator {
  id: string;
  name: string;
  currency: string;
  vatTreatment: VatTreatment;
  taxCountry: string | null;
  channels: { platform: ChannelPlatform }[];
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

function AmountText({
  cents,
  currency,
  className,
}: {
  cents: number;
  currency: string;
  className?: string;
}) {
  return (
    <td className={cn("px-3 text-right tabular-nums", className)}>
      <span className="inline-flex border border-transparent pl-2 pr-2.5">
        <span>{getCurrencySymbol(currency)}</span>
        <span className="pl-1.5">
          {(cents / 100).toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
      </span>
    </td>
  );
}

function countryFlag(iso: string) {
  return String.fromCodePoint(
    ...iso
      .toUpperCase()
      .split("")
      .map((c) => 127397 + c.charCodeAt(0)),
  );
}

function CreatorFlag({ creator }: { creator: CampaignTableCreator }) {
  if (!creator.taxCountry) return null;
  return (
    <span aria-hidden className="text-sm leading-none">
      {countryFlag(creator.taxCountry)}
    </span>
  );
}

const VAT_SHORT: Record<VatTreatment, string | null> = {
  nl_vat: `${NL_VAT_RATE_PERCENT}% VAT`,
  nl_vat_inclusive: "incl. VAT",
  reverse_charge: "reverse charge",
  none: null,
};

function creatorMeta(creator: CampaignTableCreator) {
  return [creator.currency.toUpperCase(), VAT_SHORT[creator.vatTreatment]]
    .filter((x) => x !== null)
    .join(" · ");
}

function CreatorChannels({ creator }: { creator: CampaignTableCreator }) {
  const platforms = [...new Set(creator.channels.map((ch) => ch.platform))];
  if (platforms.length === 0) return null;
  return (
    <InputGroupAddon
      align="inline-end"
      className="order-[9998] gap-1.5 pr-0 text-muted-foreground/70"
    >
      {platforms.slice(0, 3).map((platform) => (
        <PlatformIcon key={platform} platform={platform} className="size-3" />
      ))}
    </InputGroupAddon>
  );
}

function CreatorCombobox({
  control,
  index,
  creators,
  onRemove,
}: {
  control: Control<FieldValues>;
  index: number;
  creators: CampaignTableCreator[];
  onRemove: () => void;
}) {
  return (
    <Controller
      control={control}
      name={`lineItems.${index}.creatorId`}
      render={({ field }) => {
        const selected = creators.find((c) => c.id === field.value) ?? null;
        return (
          <Combobox
            items={creators}
            itemToStringValue={(c: CampaignTableCreator) => c.id}
            itemToStringLabel={(c: CampaignTableCreator) => c.name}
            value={selected}
            onValueChange={(v) =>
              field.onChange(v ? (v as CampaignTableCreator).id : "")
            }
          >
            <ComboboxInput placeholder="Select creator">
              {selected?.taxCountry && (
                <InputGroupAddon align="inline-start">
                  <CreatorFlag creator={selected} />
                </InputGroupAddon>
              )}
              {selected && <CreatorChannels creator={selected} />}
            </ComboboxInput>
            <ComboboxContent className="min-w-72">
              <ComboboxList>
                {(c: CampaignTableCreator) => (
                  <ComboboxItem key={c.id} value={c}>
                    <span className="flex w-4 shrink-0 justify-center">
                      <CreatorFlag creator={c} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {creatorMeta(c)}
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxList>
              <ComboboxEmpty>No creators match.</ComboboxEmpty>
              <div className="p-1">
                <ComboboxSeparator className="mt-0" />
                <button
                  type="button"
                  onClick={onRemove}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                  Remove row
                </button>
              </div>
            </ComboboxContent>
          </Combobox>
        );
      }}
    />
  );
}

function EstimateLine({
  creator,
  amount,
  campaignCurrency,
  fxRates,
}: {
  creator: CampaignTableCreator | null;
  amount: number;
  campaignCurrency: string;
  fxRates: Record<string, number> | null;
}) {
  if (!creator || amount <= 0) return null;
  const estimateCents = estimateInCreatorCurrency(
    toCents(amount),
    campaignCurrency,
    creator.currency,
    fxRates?.[creator.currency.toUpperCase()] ?? null,
  );
  if (estimateCents === null) return null;
  return (
    <span className="pr-[11px] text-xs text-muted-foreground tabular-nums">
      ≈ {formatCurrency(estimateCents, creator.currency)} to creator
    </span>
  );
}

function PercentInput({
  value,
  onChange,
  onBlur,
}: {
  value: number;
  onChange: (value: number) => void;
  onBlur: () => void;
}) {
  const [raw, setRaw] = useState(() => String(value));
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if ((Number(raw) || 0) !== value) setRaw(String(value));
  }
  return (
    <InputGroup className="w-auto">
      <InputGroupInput
        type="text"
        inputMode="decimal"
        aria-label="Platform fee percentage"
        value={raw}
        onChange={(e) => {
          const next = e.target.value.replace(",", ".");
          const percent = percentFromText(next);
          if (percent === null) return;
          setRaw(next);
          onChange(percent);
        }}
        onBlur={onBlur}
        placeholder="0"
        className="w-auto flex-none field-sizing-content pr-0! text-right text-sm tabular-nums"
      />
      <InputGroupAddon
        align="inline-end"
        className="pr-2.5 font-normal text-muted-foreground"
      >
        %
      </InputGroupAddon>
    </InputGroup>
  );
}

type FeeMode = "percent" | "fixed";

function FeeModeToggle({
  mode,
  currencySymbol,
  onChange,
}: {
  mode: FeeMode;
  currencySymbol: string;
  onChange: (mode: FeeMode) => void;
}) {
  const item =
    "inline-flex h-full min-w-7 items-center justify-center rounded-md px-2 text-xs font-medium text-foreground/60 transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm";
  return (
    <ToggleGroup.Root
      type="single"
      value={mode}
      onValueChange={(next) => {
        if (next === "percent" || next === "fixed") onChange(next);
      }}
      aria-label="Platform fee mode"
      className="inline-flex h-8 items-center rounded-lg bg-muted p-[3px]"
    >
      <ToggleGroup.Item
        value="percent"
        aria-label="Percentage"
        className={item}
      >
        %
      </ToggleGroup.Item>
      <ToggleGroup.Item
        value="fixed"
        aria-label="Fixed amount"
        className={item}
      >
        {currencySymbol}
      </ToggleGroup.Item>
    </ToggleGroup.Root>
  );
}

function Th({
  children,
  align = "left",
  required,
}: {
  children?: React.ReactNode;
  align?: "left" | "right";
  required?: boolean;
}) {
  return (
    <th
      className={cn(
        "px-3 py-2 font-semibold",
        align === "right" ? "text-right" : "text-left",
      )}
    >
      {children}
      {required && (
        <span aria-hidden="true" className="text-muted-foreground/70">
          *
        </span>
      )}
    </th>
  );
}

export function CampaignLineItemsTableEditable<T extends FieldValues>(
  props: EditableProps<T>,
) {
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
  const { field: feeAmountField } = useController({
    control,
    name: "platformFeeAmount",
  });
  const { field: feePercentField } = useController({
    control,
    name: "platformFeePercent",
  });
  const feePercent =
    typeof feePercentField.value === "number" ? feePercentField.value : null;

  const lines = lineItemsValue.map((li) => ({
    amountCents: toCents(Number(li.amount) || 0),
    vatTreatment:
      creators.find((c) => c.id === li.creatorId)?.vatTreatment ?? "none",
  }));
  const feeCents = platformFeeCents({
    subtotalCents: lineItemsSubtotalCents(lines),
    platformFeePercent: feePercent,
    platformFeeAmount: toCents(Number(feeAmountField.value) || 0),
  });
  const totals = campaignInvoiceTotals({ lines, platformFeeAmount: feeCents });
  const brandVat = vatCents(totals.total, brandVatTreatment);
  const gross = grossCents(totals.total, brandVatTreatment);
  const currencySymbol = getCurrencySymbol(campaignCurrency);

  function changeFeeMode(mode: FeeMode) {
    if (mode === "fixed") {
      feeAmountField.onChange(toMajor(feeCents));
      feePercentField.onChange(null);
    } else {
      feePercentField.onChange(DEFAULT_PLATFORM_FEE_PERCENT);
    }
  }

  return (
    <div className="rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[36%]" />
          <col />
          <col className="w-[200px]" />
        </colgroup>
        <thead className="border-b text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
          <tr>
            <Th required>CREATOR</Th>
            <Th>DELIVERABLE</Th>
            <Th align="right" required>
              AMOUNT
            </Th>
          </tr>
        </thead>
        <tbody>
          {fields.map((row, index) => {
            const amount = Number(lineItemsValue[index]?.amount) || 0;
            const creator =
              creators.find((c) => c.id === lineItemsValue[index]?.creatorId) ??
              null;
            const creatorVat =
              creator?.vatTreatment === "nl_vat"
                ? vatCents(toCents(amount), "nl_vat")
                : null;
            return (
              <Fragment key={row.id}>
                <tr>
                  <td className="px-3 py-2 align-top">
                    <CreatorCombobox
                      control={control}
                      index={index}
                      creators={creators}
                      onRemove={() => remove(index)}
                    />
                  </td>
                  <td className="px-3 py-2 align-top">
                    <Controller
                      control={control}
                      name={`lineItems.${index}.description`}
                      render={({ field }) => (
                        <Input
                          {...field}
                          value={field.value ?? ""}
                          placeholder="e.g. YouTube integration"
                        />
                      )}
                    />
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div className="flex flex-col items-end gap-1">
                      <MoneyInputController
                        control={control}
                        name={`lineItems.${index}.amount`}
                        currencySymbol={currencySymbol}
                      />
                      <EstimateLine
                        creator={creator}
                        amount={amount}
                        campaignCurrency={campaignCurrency}
                        fxRates={fxRates}
                      />
                    </div>
                  </td>
                </tr>
                {creator && creatorVat !== null && (
                  <tr>
                    <td
                      colSpan={2}
                      className="px-3 pb-2 text-xs text-muted-foreground"
                    >
                      <span className="flex items-center gap-2 pl-3">
                        <CornerDownRight
                          className="size-3 shrink-0"
                          aria-hidden="true"
                        />
                        VAT {NL_VAT_RATE_PERCENT}% charged by {creator.name},
                        passed through
                      </span>
                    </td>
                    <AmountText
                      cents={creatorVat}
                      currency={campaignCurrency}
                      className="pb-2 text-xs text-muted-foreground"
                    />
                  </tr>
                )}
              </Fragment>
            );
          })}
          <tr>
            <td colSpan={3} className="px-3 pt-1 pb-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2.5 text-xs text-muted-foreground"
                onClick={() =>
                  append({ description: "", amount: 0, creatorId: "" })
                }
              >
                <Plus className="size-3.5" />
                Add line
              </Button>
            </td>
          </tr>
        </tbody>
        <tfoot className="border-t">
          <tr>
            <td colSpan={2} className="px-3 pt-2 pb-1 text-muted-foreground">
              <div className="@container/fee">
                <div className="flex flex-col items-end gap-1.5 @[15rem]/fee:flex-row @[15rem]/fee:items-center @[15rem]/fee:justify-end @[15rem]/fee:gap-2">
                  <span className="whitespace-nowrap">Platform fee</span>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 @[15rem]/fee:flex-nowrap @[15rem]/fee:gap-2">
                    <FeeModeToggle
                      mode={feePercent === null ? "fixed" : "percent"}
                      currencySymbol={currencySymbol}
                      onChange={changeFeeMode}
                    />
                    {feePercent !== null && (
                      <PercentInput
                        value={feePercent}
                        onChange={feePercentField.onChange}
                        onBlur={feePercentField.onBlur}
                      />
                    )}
                  </div>
                </div>
              </div>
            </td>
            {feePercent === null ? (
              <td className="px-3 pt-2 pb-1 align-middle">
                <div className="flex justify-end">
                  <MoneyInput
                    value={feeAmountField.value}
                    onChange={feeAmountField.onChange}
                    onBlur={feeAmountField.onBlur}
                    name={feeAmountField.name}
                    ref={feeAmountField.ref}
                    aria-label="Platform fee amount"
                    currencySymbol={currencySymbol}
                  />
                </div>
              </td>
            ) : (
              <AmountText
                cents={feeCents}
                currency={campaignCurrency}
                className="pt-2 pb-1 align-middle"
              />
            )}
          </tr>
          <tr>
            <td
              colSpan={2}
              className="px-3 pt-1 pb-1 text-right text-muted-foreground"
            >
              Subtotal
            </td>
            <AmountText
              cents={totals.total}
              currency={campaignCurrency}
              className="pt-1 pb-1 text-muted-foreground"
            />
          </tr>
          {brandVatTreatment === "nl_vat" && (
            <tr>
              <td
                colSpan={2}
                className="px-3 pt-1 pb-3 text-right text-muted-foreground"
              >
                VAT {NL_VAT_RATE_PERCENT}%
              </td>
              <AmountText
                cents={brandVat}
                currency={campaignCurrency}
                className="pt-1 pb-3 text-muted-foreground"
              />
            </tr>
          )}
          <tr className="border-t">
            <td colSpan={2} className="px-3 py-3 text-right font-medium">
              Total
            </td>
            <AmountText
              cents={gross}
              currency={campaignCurrency}
              className="py-3 text-base font-semibold"
            />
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
