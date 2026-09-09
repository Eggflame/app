"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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

/** A checkbox column only earns its place once two rows could share a bulk action. */
export function warrantsBulkSelect(
  rows: SettlementRow[],
  gate: (row: SettlementRow) => SelectionGate,
): boolean {
  return rows.filter((row) => gate(row).eligible).length >= 2;
}

export function TitleCell({
  title,
  subtitle,
  subtitleHref,
}: {
  title: string;
  subtitle: string;
  subtitleHref?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-foreground/80">{title}</p>
      {subtitleHref ? (
        <Link
          href={subtitleHref}
          className="mt-0.5 block truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          {subtitle}
        </Link>
      ) : (
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {subtitle}
        </p>
      )}
    </div>
  );
}
