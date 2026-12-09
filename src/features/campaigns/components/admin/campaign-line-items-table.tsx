"use client";

import { useRef, useState } from "react";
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
import { DeleteIcon } from "@/components/icons";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
  percentFromText,
  platformFeeAmountAfterPercentChange,
  platformFeeCents,
  platformFeeFieldsDisabled,
} from "@/features/campaigns/platform-fee";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { formatCurrency } from "@/lib/format";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import {
  type Cents,
  formMajor,
  type Major,
  toCents,
  toMajor,
} from "@/lib/money";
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
  amount: Major;
  creatorId: string;
}

export type LineItemsFormValues = FieldValues & {
  lineItems?: { amount: Major }[];
  platformFeeAmount?: Major;
};

interface EditableProps<T extends FieldValues> {
  // Only `control` is generic: that is what callers were casting before. It
  // accepts any parent's typed `form.control` with no cast at the call site.
  control: Control<T>;
  fields: FieldArrayWithId<FieldValues, "lineItems", "id">[];
  // `append` is contravariant in its value type and the two parent forms have
  // incompatible line-item elements (create requires `description`, edit makes
  // it optional), so it can't be expressed generically. The table only appends
  // a blank row, so `any` is the pragmatic boundary here.
  // biome-ignore lint/suspicious/noExplicitAny: see note above (#886)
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
  cents: Cents;
  currency: string;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "px-2 text-right tabular-nums @max-[46rem]:pr-3",
        className,
      )}
    >
      <span className="inline-flex border border-transparent pl-2 pr-2.5">
        <span>{getCurrencySymbol(currency)}</span>
        <span className="pl-1.5">
          {
            // biome-ignore lint/plugin: existing case, see #884
            (cents / 100).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          }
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
}: {
  control: Control<FieldValues>;
  index: number;
  creators: CampaignTableCreator[];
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
            <ComboboxInput
              aria-label={`Creator, line ${index + 1}`}
              placeholder="Select creator"
            >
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
  amount: Major;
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
    <span className="max-w-full pr-[11px] text-right text-xs text-muted-foreground tabular-nums">
      ≈{" "}
      <span className="whitespace-nowrap">
        {formatCurrency(estimateCents, creator.currency)}
      </span>{" "}
      to creator
    </span>
  );
}

function percentFromRaw(raw: string) {
  return raw === "" ? null : Number(raw) || 0;
}

const FEE_BOX_DISABLED =
  "data-[disabled=true]:bg-muted data-[disabled=true]:shadow-none dark:data-[disabled=true]:bg-input/30 [&_input:disabled]:text-muted-foreground [&_input:disabled]:opacity-100 [&_[data-slot=input-group-addon]]:opacity-100!";

function PercentInput({
  value,
  onChange,
  onBlur,
  disabled,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  onBlur: () => void;
  disabled: boolean;
}) {
  const [raw, setRaw] = useState(() => (value === null ? "" : String(value)));
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (percentFromRaw(raw) !== value)
      setRaw(value === null ? "" : String(value));
  }
  return (
    <InputGroup
      className={cn("w-19 shrink-0", FEE_BOX_DISABLED)}
      data-disabled={disabled}
    >
      <InputGroupInput
        type="text"
        inputMode="decimal"
        aria-label="Platform fee percentage"
        value={raw}
        onChange={(e) => {
          const next = e.target.value.replace(",", ".");
          const percent = next === "" ? null : percentFromText(next);
          if (next !== "" && percent === null) return;
          setRaw(next);
          onChange(percent);
        }}
        onBlur={onBlur}
        disabled={disabled}
        placeholder={disabled ? undefined : "0"}
        className="min-w-0 pr-0! pl-0 text-right text-sm tabular-nums"
      />
      <InputGroupAddon
        align="inline-end"
        className="pr-2.5 pl-px font-normal text-muted-foreground"
      >
        %
      </InputGroupAddon>
    </InputGroup>
  );
}

const STACKED_ROW =
  "@max-[46rem]:grid @max-[46rem]:grid-cols-[minmax(0,1fr)_auto]";
const STACKED_LINE = "@max-[46rem]:border-b @max-[46rem]:py-2";
const AMOUNT_BOX = "w-full shrink-0 @max-[46rem]:w-40 [&_input]:flex-1";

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
        "px-2 py-2.5 first:pl-4",
        align === "right" ? "pr-[19px] text-right" : "text-left",
      )}
    >
      {children}
      {required && (
        <span aria-hidden="true" className="text-muted-foreground">
          *
        </span>
      )}
    </th>
  );
}

export function CampaignLineItemsTableEditable<T extends LineItemsFormValues>(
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
    amountCents: toCents(formMajor(li.amount)),
    vatTreatment:
      creators.find((c) => c.id === li.creatorId)?.vatTreatment ?? "none",
  }));
  const subtotalCents = lineItemsSubtotalCents(lines);
  const feeCents = platformFeeCents({
    subtotalCents,
    platformFeePercent: feePercent,
    platformFeeAmount: toCents(formMajor(feeAmountField.value)),
  });
  const totals = campaignInvoiceTotals({ lines, platformFeeAmount: feeCents });
  const brandVat = vatCents(totals.total, brandVatTreatment);
  const gross = grossCents(totals.total, brandVatTreatment);
  const currencySymbol = getCurrencySymbol(campaignCurrency);

  const feeDisabled = platformFeeFieldsDisabled({
    percent: feePercent,
    amountCents: feeCents,
  });

  const addLineRef = useRef<HTMLButtonElement>(null);
  const focusAfterConfirmRef = useRef<HTMLElement | null>(null);
  const [confirmRemoveIndex, setConfirmRemoveIndex] = useState<number | null>(
    null,
  );

  function removeLine(index: number) {
    remove(index);
    addLineRef.current?.focus();
  }

  function requestRemoveLine(index: number, button: HTMLElement) {
    const line = lineItemsValue[index];
    if (line?.creatorId || line?.description || Number(line?.amount)) {
      focusAfterConfirmRef.current = button;
      setConfirmRemoveIndex(index);
    } else {
      removeLine(index);
    }
  }

  function changeFeePercent(percent: number | null) {
    feeAmountField.onChange(
      toMajor(platformFeeAmountAfterPercentChange(percent, feeCents)),
    );
    feePercentField.onChange(percent);
  }

  return (
    <div className="@container relative overflow-x-auto rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm @max-[46rem]:block">
        <colgroup>
          <col className="w-80" />
          <col />
          <col className="w-44" />
          <col className="w-11" />
        </colgroup>
        <thead className="border-b caps text-muted-foreground @max-[46rem]:sr-only">
          <tr>
            <Th required>Creator</Th>
            <Th>Deliverable</Th>
            <Th align="right" required>
              Amount
            </Th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="@max-[46rem]:block">
          {fields.map((row, index) => {
            const amount = formMajor(lineItemsValue[index]?.amount);
            const creator =
              creators.find((c) => c.id === lineItemsValue[index]?.creatorId) ??
              null;
            return (
              <tr key={row.id} className={cn(STACKED_ROW, STACKED_LINE)}>
                <td className="py-2 pr-2 pl-3 align-top @[46rem]:pl-4">
                  <CreatorCombobox
                    control={control}
                    index={index}
                    creators={creators}
                  />
                </td>
                <td className="px-2 py-2 align-top @max-[46rem]:col-span-2 @max-[46rem]:px-3">
                  <Controller
                    control={control}
                    name={`lineItems.${index}.description`}
                    render={({ field }) => (
                      <Input
                        {...field}
                        value={field.value ?? ""}
                        aria-label={`Deliverable, line ${index + 1}`}
                        placeholder="e.g. YouTube integration"
                      />
                    )}
                  />
                </td>
                <td className="px-2 py-2 align-top @max-[46rem]:col-span-2 @max-[46rem]:px-3">
                  <div className="flex flex-col items-end gap-1">
                    <MoneyInputController
                      className={AMOUNT_BOX}
                      control={control}
                      name={`lineItems.${index}.amount`}
                      aria-label={`Amount, line ${index + 1}`}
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
                <td className="py-2 pr-2 align-top @max-[46rem]:col-start-2 @max-[46rem]:row-start-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove line ${index + 1}`}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={(event) =>
                      requestRemoveLine(index, event.currentTarget)
                    }
                  >
                    <DeleteIcon />
                  </Button>
                </td>
              </tr>
            );
          })}
          <tr className="@max-[46rem]:block">
            <td
              colSpan={4}
              className="px-3 pt-1 pb-3 @max-[46rem]:block @[46rem]:px-4"
            >
              <Button
                ref={addLineRef}
                type="button"
                variant="ghost"
                size="sm"
                className="-ml-2.5 text-xs text-muted-foreground"
                onClick={() =>
                  append({ description: "", amount: 0, creatorId: "" })
                }
              >
                Add line
              </Button>
            </td>
          </tr>
        </tbody>
        <tfoot className="border-t @max-[46rem]:block">
          <tr className={STACKED_ROW}>
            <td
              colSpan={2}
              className="pt-3 pr-2 pb-1 pl-3 align-middle @[46rem]:pl-4"
            >
              <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 @[46rem]:gap-x-3">
                <span className="whitespace-nowrap text-muted-foreground">
                  Platform fee
                </span>
                <PercentInput
                  value={feePercent}
                  onChange={changeFeePercent}
                  onBlur={feePercentField.onBlur}
                  disabled={feeDisabled.percent}
                />
              </div>
            </td>
            <td className="px-2 pt-3 pb-1 align-middle @max-[46rem]:self-end @max-[46rem]:pr-3 @max-[46rem]:pl-0">
              <div className="flex justify-end">
                <MoneyInput
                  value={toMajor(feeCents)}
                  onChange={feeAmountField.onChange}
                  onBlur={feeAmountField.onBlur}
                  name={feeAmountField.name}
                  ref={feeAmountField.ref}
                  aria-label="Platform fee amount"
                  currencySymbol={currencySymbol}
                  className={cn(AMOUNT_BOX, FEE_BOX_DISABLED)}
                  disabled={feeDisabled.amount}
                />
              </div>
            </td>
            <td className="@max-[46rem]:hidden" />
          </tr>
          <tr className={STACKED_ROW}>
            <td
              colSpan={2}
              className="py-1 pr-2 pl-4 text-right text-muted-foreground"
            >
              Subtotal
            </td>
            <AmountText
              cents={totals.total}
              currency={campaignCurrency}
              className="pt-1 pb-1 text-muted-foreground"
            />
            <td className="@max-[46rem]:hidden" />
          </tr>
          {brandVatTreatment === "nl_vat" && (
            <tr className={STACKED_ROW}>
              <td
                colSpan={2}
                className="pt-1 pr-2 pb-3 pl-4 text-right text-muted-foreground"
              >
                VAT {NL_VAT_RATE_PERCENT}%
              </td>
              <AmountText
                cents={brandVat}
                currency={campaignCurrency}
                className="pt-1 pb-3 text-muted-foreground"
              />
              <td className="@max-[46rem]:hidden" />
            </tr>
          )}
          <tr className={cn("border-t", STACKED_ROW)}>
            <td colSpan={2} className="py-3 pr-2 pl-4 text-right font-medium">
              Total
            </td>
            <AmountText
              cents={gross}
              currency={campaignCurrency}
              className="py-3 text-base font-semibold"
            />
            <td className="@max-[46rem]:hidden" />
          </tr>
        </tfoot>
      </table>
      <ConfirmDialog
        open={confirmRemoveIndex !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmRemoveIndex(null);
        }}
        title={`Remove line ${(confirmRemoveIndex ?? 0) + 1}?`}
        description="The creator, description and amount on this line are removed."
        confirmLabel="Remove"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          focusAfterConfirmRef.current?.focus();
        }}
        variant="destructive"
        onConfirm={() => {
          if (confirmRemoveIndex !== null) {
            removeLine(confirmRemoveIndex);
            focusAfterConfirmRef.current = addLineRef.current;
          }
          setConfirmRemoveIndex(null);
        }}
      />
    </div>
  );
}
