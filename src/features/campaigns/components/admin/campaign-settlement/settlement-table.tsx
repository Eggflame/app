"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Option } from "@/types/data-table";
import type { SettlementRow } from "./types";

export type SelectionGate =
  | { eligible: true }
  | { eligible: false; reason: string };

/**
 * Leading checkbox column whose header only acts on rows passing `gate`;
 * ineligible rows stay unselectable and explain why on hover.
 */
export function selectColumn({
  gate,
  allLabel,
  rowLabel,
}: {
  gate: (row: SettlementRow) => SelectionGate;
  allLabel: string;
  rowLabel: string;
}): ColumnDef<SettlementRow> {
  return {
    id: "select",
    header: ({ table }) => {
      const eligible = table
        .getRowModel()
        .rows.filter((r) => gate(r.original).eligible);
      if (eligible.length === 0) {
        return <Checkbox disabled aria-label={allLabel} />;
      }
      const selected = eligible.filter((r) => r.getIsSelected()).length;
      return (
        <Checkbox
          checked={
            selected === eligible.length
              ? true
              : selected > 0
                ? "indeterminate"
                : false
          }
          onCheckedChange={(value) => {
            for (const r of eligible) r.toggleSelected(value === true);
          }}
          aria-label={allLabel}
        />
      );
    },
    cell: ({ row }) => {
      const result = gate(row.original);
      const checkbox = (
        <Checkbox
          checked={row.getIsSelected()}
          disabled={!result.eligible}
          onCheckedChange={(value) => row.toggleSelected(value === true)}
          aria-label={rowLabel}
        />
      );
      if (result.eligible) return checkbox;
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>{checkbox}</span>
          </TooltipTrigger>
          <TooltipContent>{result.reason}</TooltipContent>
        </Tooltip>
      );
    },
    enableSorting: false,
    enableHiding: false,
    size: 32,
  };
}

/** Distinct labels in first-seen order, counted, for a faceted Status filter. */
export function statusOptions(labels: string[]): Option[] {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, count]) => ({ label, value: label, count }));
}

export function includesFilter(
  row: { getValue: (id: string) => unknown },
  id: string,
  value: string[],
) {
  return value.includes(String(row.getValue(id)));
}

export function TitleCell({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-foreground/80">{title}</p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">
        {subtitle}
      </p>
    </div>
  );
}
