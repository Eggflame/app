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
}: {
  showCurrencyCode: boolean;
  locale: string;
}): ColumnDef<BrandInvoiceRow>[] {
  return [
    {
      accessorKey: "campaignName",
      header: "Campaign",
      size: 220,
      cell: ({ row }) => (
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
      header: "",
      size: 148,
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => {
        const { hostedUrl, isUnpaid } = row.original;
        if (!hostedUrl) return null;

        if (isUnpaid) {
          return (
            <div className="flex justify-end">
              <Button asChild size="sm">
                <a href={hostedUrl} target="_blank" rel="noopener noreferrer">
                  Pay invoice
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </Button>
            </div>
          );
        }

        return (
          <div className="flex justify-end">
            <a
              href={hostedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              View
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
        );
      },
    },
  ];
}
