"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink } from "lucide-react";
import { DateCell } from "@/components/shared/date-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { Placeholder } from "@/components/shared/placeholder";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { utcShortDayOptions } from "../home";
import type { BrandInvoiceRow } from "../invoices";

export function createBrandInvoicesColumns({
  showCurrencyCode,
  locale,
  compact = false,
}: {
  showCurrencyCode: boolean;
  locale: string;
  compact?: boolean;
}): ColumnDef<BrandInvoiceRow>[] {
  return [
    {
      accessorKey: "campaignName",
      header: "Campaign",
      ...(compact ? {} : { size: 220 }),
      cell: ({ row }) =>
        compact ? (
          <div className="min-w-0 space-y-1 py-0.5">
            <span
              className="block truncate font-medium text-foreground"
              title={row.original.campaignName}
            >
              {row.original.campaignName}
            </span>
            <StatusBadge status={row.original.status} />
          </div>
        ) : (
          <span
            className="block truncate font-medium text-foreground"
            title={row.original.campaignName}
          >
            {row.original.campaignName}
          </span>
        ),
    },
    {
      accessorKey: "number",
      header: "Invoice",
      size: 120,
      cell: ({ row }) =>
        row.original.number ? (
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            {row.original.number}
          </span>
        ) : (
          <Placeholder tone="muted" />
        ),
    },
    {
      accessorKey: "issuedAt",
      header: "Issued",
      size: 110,
      cell: ({ row }) => (
        <DateCell
          date={row.original.issuedAt}
          locale={locale}
          options={
            row.original.issuedAt
              ? utcShortDayOptions(row.original.issuedAt)
              : undefined
          }
          className="font-mono text-xs tabular-nums"
        />
      ),
    },
    {
      accessorKey: "dueDate",
      header: "Due",
      size: 110,
      cell: ({ row }) => (
        <DateCell
          date={row.original.dueDate}
          locale={locale}
          options={
            row.original.dueDate
              ? utcShortDayOptions(row.original.dueDate)
              : undefined
          }
          className={
            row.original.isOverdue
              ? "font-mono text-xs tabular-nums text-destructive font-medium"
              : "font-mono text-xs tabular-nums"
          }
        />
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      size: 140,
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      accessorKey: "amountDueCents",
      header: () => <div className="text-right">Amount</div>,
      size: 140,
      cell: ({ row }) => (
        <MoneyCell
          amountCents={row.original.amountDueCents}
          currency={row.original.currency}
          showCurrencyCode={showCurrencyCode}
          locale={locale}
        />
      ),
    },
    {
      id: "actions",
      header: compact ? () => <div className="text-right">Amount</div> : "",
      size: 148,
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => {
        const { hostedUrl, isUnpaid } = row.original;
        const action = hostedUrl ? (
          isUnpaid ? (
            <Button asChild size="sm" className="h-9 md:h-8">
              <a href={hostedUrl} target="_blank" rel="noopener noreferrer">
                Pay invoice
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </Button>
          ) : (
            <a
              href={hostedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 -my-1.5 items-center gap-1 py-1.5 text-[13px] font-semibold text-muted-foreground hover:text-foreground transition-colors md:my-0 md:min-h-0 md:py-0"
            >
              View
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )
        ) : null;

        if (compact) {
          return (
            <div className="flex flex-col items-end gap-1.5 py-0.5">
              <MoneyCell
                amountCents={row.original.amountDueCents}
                currency={row.original.currency}
                showCurrencyCode={showCurrencyCode}
                locale={locale}
              />
              {action}
            </div>
          );
        }

        if (!action) return null;
        return <div className="flex justify-end">{action}</div>;
      },
    },
  ];
}
