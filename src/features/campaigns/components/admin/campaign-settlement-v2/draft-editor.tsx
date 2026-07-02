"use client";

import { Trash2, Users } from "lucide-react";
import { useState } from "react";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/format";
import {
  BRAND_NAME,
  CAMPAIGN_CURRENCY,
  CREATOR_POOL,
  convertedCents,
  lineTotal,
  type V2Creator,
  type V2State,
} from "./state";

interface DraftEditorProps {
  state: V2State;
  onPatch: (patch: Partial<V2State>) => void;
  onPatchCreator: (creatorId: string, patch: Partial<V2Creator>) => void;
  onAddCreator: (poolId: string) => void;
  onRemoveCreator: (creatorId: string) => void;
}

export function DraftEditor({
  state,
  onPatch,
  onPatchCreator,
  onAddCreator,
  onRemoveCreator,
}: DraftEditorProps) {
  const available = CREATOR_POOL.filter(
    (pool) => !state.creators.some((c) => c.id === pool.id),
  );

  return (
    <div className="space-y-10">
      <SectionShell
        title="Details"
        description="Name, brief, and an optional reference for your records."
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="v2-name">Campaign name</FieldLabel>
            <Input
              id="v2-name"
              value={state.name}
              onChange={(e) => onPatch({ name: e.target.value })}
              placeholder="e.g. Spring launch"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="v2-brief">
              Brief
              <span className="ml-1.5 text-[11px] font-normal text-muted-foreground/70">
                (optional)
              </span>
            </FieldLabel>
            <Textarea
              id="v2-brief"
              value={state.brief}
              onChange={(e) => onPatch({ brief: e.target.value })}
              placeholder="What is this campaign about?"
              className="min-h-[80px]"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="v2-reference">
              Reference
              <span className="ml-1.5 text-[11px] font-normal text-muted-foreground/70">
                (optional)
              </span>
            </FieldLabel>
            <Input
              id="v2-reference"
              value={state.referenceId}
              onChange={(e) => onPatch({ referenceId: e.target.value })}
              placeholder="e.g. PO-123"
              className="font-mono"
            />
            <FieldDescription>Appears on the invoice.</FieldDescription>
          </Field>
        </FieldGroup>
      </SectionShell>

      <SectionShell
        title="Brand"
        description="The customer for this campaign. Currency and tax come from the brand."
      >
        <div className="rounded-lg border bg-muted/20 p-4">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                BRAND
              </p>
              <p className="text-sm font-medium">{BRAND_NAME}</p>
              <p className="font-mono text-xs text-muted-foreground">
                nordic-bloom
              </p>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                BILLING ADDRESS
              </p>
              <div className="space-y-0.5 text-sm">
                <p>Ryesgade 21</p>
                <p>2200 Copenhagen</p>
                <p>Denmark</p>
              </div>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                CURRENCY · STRIPE CUSTOMER
              </p>
              <p className="text-sm">{CAMPAIGN_CURRENCY}</p>
              <p className="font-mono text-xs text-muted-foreground">
                cus_NordicBloom01
              </p>
            </div>
          </div>
        </div>
      </SectionShell>

      <SectionShell
        title="Line items"
        description="One row per creator engagement. Each line carries the deliverable brief and the payout."
      >
        {state.creators.length === 0 ? (
          <div className="rounded-lg border py-12 text-center">
            <Users className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-3 text-sm font-medium">
              No creators on this campaign yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Add a creator to set their deliverable and payout.
            </p>
            {available.length > 0 && (
              <div className="mt-4 flex justify-center">
                <AddCreatorSelect available={available} onAdd={onAddCreator} />
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[22%]" />
                <col className="w-[36%]" />
                <col className="w-[150px]" />
                <col className="w-[130px]" />
                <col className="w-10" />
              </colgroup>
              <thead className="border-b text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">CREATOR</th>
                  <th className="px-3 py-2 text-left font-semibold">
                    DELIVERABLE
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">PAYOUT</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    EST. PAYOUT
                  </th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.creators.map((creator) => (
                  <DraftRow
                    key={creator.id}
                    creator={creator}
                    onPatchCreator={onPatchCreator}
                    onRemoveCreator={onRemoveCreator}
                  />
                ))}
                {available.length > 0 && (
                  <tr>
                    <td colSpan={5} className="border-t">
                      <AddCreatorSelect
                        available={available}
                        onAdd={onAddCreator}
                        asRow
                      />
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="border-t">
                <tr className="border-b">
                  <td colSpan={2} className="px-3 py-2.5 text-muted-foreground">
                    Subtotal
                  </td>
                  <td
                    colSpan={3}
                    className="py-2.5 pr-3 text-right font-medium tabular-nums"
                  >
                    {formatCurrency(lineTotal(state), CAMPAIGN_CURRENCY)}
                  </td>
                </tr>
                <tr className="border-b">
                  <td colSpan={2} className="px-3 py-2.5">
                    Platform fee
                  </td>
                  <td colSpan={3} className="py-2 pr-3 align-middle">
                    <div className="flex justify-end">
                      <MoneyInput
                        cents={state.platformFee}
                        onCommit={(cents) => onPatch({ platformFee: cents })}
                      />
                    </div>
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} className="px-3 py-2.5 font-medium">
                    Total
                  </td>
                  <td
                    colSpan={3}
                    className="py-2.5 pr-3 text-right font-semibold tabular-nums"
                  >
                    {formatCurrency(
                      lineTotal(state) + state.platformFee,
                      CAMPAIGN_CURRENCY,
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </SectionShell>
    </div>
  );
}

function DraftRow({
  creator,
  onPatchCreator,
  onRemoveCreator,
}: {
  creator: V2Creator;
  onPatchCreator: (creatorId: string, patch: Partial<V2Creator>) => void;
  onRemoveCreator: (creatorId: string) => void;
}) {
  const converted = convertedCents(creator);

  return (
    <tr className="border-b last:border-b-0">
      <td className="px-3 py-2 align-middle">
        <p className="truncate text-sm font-medium">{creator.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {creator.handle}
        </p>
      </td>
      <td className="px-3 py-2 align-middle">
        <Input
          value={creator.brief}
          onChange={(e) =>
            onPatchCreator(creator.id, { brief: e.target.value })
          }
          placeholder="e.g. reel + 2 stories"
          className="h-9 text-sm"
          aria-label={`Deliverable for ${creator.name}`}
        />
      </td>
      <td className="py-2 pr-3 align-middle">
        <div className="flex justify-end">
          <MoneyInput
            cents={creator.amount}
            onCommit={(cents) => onPatchCreator(creator.id, { amount: cents })}
            ariaLabel={`Payout for ${creator.name}`}
          />
        </div>
      </td>
      <td className="px-3 py-2 text-right align-middle text-xs">
        {converted !== null ? (
          <span className="text-muted-foreground tabular-nums">
            ~ {formatCurrency(converted, creator.currency)}
          </span>
        ) : (
          <span className="text-muted-foreground/60">–</span>
        )}
      </td>
      <td className="pr-2 align-middle">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => onRemoveCreator(creator.id)}
          aria-label={`Remove ${creator.name}`}
        >
          <Trash2 className="size-3.5" />
        </Button>
      </td>
    </tr>
  );
}

function MoneyInput({
  cents,
  onCommit,
  ariaLabel,
}: {
  cents: number;
  onCommit: (cents: number) => void;
  ariaLabel?: string;
}) {
  const [value, setValue] = useState(() => (cents / 100).toString());

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground">€</span>
      <Input
        inputMode="decimal"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => {
          setValue(e.target.value);
          const parsed = Number.parseFloat(e.target.value);
          if (!Number.isNaN(parsed) && parsed >= 0) {
            onCommit(Math.round(parsed * 100));
          }
        }}
        onBlur={() => setValue((cents / 100).toString())}
        className="h-9 w-24 text-right text-sm"
      />
    </div>
  );
}

function AddCreatorSelect({
  available,
  onAdd,
  asRow,
}: {
  available: { id: string; name: string; handle: string }[];
  onAdd: (poolId: string) => void;
  asRow?: boolean;
}) {
  return (
    <Select value="" onValueChange={onAdd}>
      <SelectTrigger
        className={
          asRow
            ? "h-9 w-full justify-center rounded-none border-0 bg-transparent text-xs text-muted-foreground shadow-none hover:bg-muted/50 [&_svg]:hidden"
            : "h-9 w-52"
        }
      >
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          + Add line item
        </span>
      </SelectTrigger>
      <SelectContent>
        {available.map((pool) => (
          <SelectItem key={pool.id} value={pool.id}>
            {pool.name} · {pool.handle}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
