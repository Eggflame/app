"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink } from "lucide-react";
import { formatDateCellText } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { Placeholder } from "@/components/shared/placeholder";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
      minSize: 180,
      cell: ({ row }) => (
        <IdentityCell
          primary={row.original.campaignName}
          secondary={row.original.number}
          secondaryClassName="font-mono tabular-nums"
        />
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      size: 140,
      cell: ({ row }) => (
        <StatusBadge status={row.original.status} kind="brandInvoice" />
      ),
    },
    {
      accessorKey: "dueDate",
      header: "Due",
      size: 104,
      cell: ({ row }) => <BrandInvoiceDue row={row.original} locale={locale} />,
    },
    {
      accessorKey: "amountDueCents",
      header: () => <div className="text-right">Amount</div>,
      size: 130,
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
      cell: ({ row }) =>
        row.original.hostedUrl ? (
          <div className="flex justify-end">
            <BrandInvoiceAction row={row.original} />
          </div>
        ) : null,
    },
  ];
}

function shortDay(date: Date, locale: string): string {
  return formatDateCellText(date, locale, utcShortDayOptions(date));
}

export function BrandInvoiceDue({
  row,
  locale,
}: {
  row: BrandInvoiceRow;
  locale: string;
}) {
  if (!row.dueDate) return <Placeholder tone="muted" />;
  return (
    <span
      title={
        row.issuedAt ? `Issued ${shortDay(row.issuedAt, locale)}` : undefined
      }
      className={cn(
        "font-mono text-xs tabular-nums",
        row.isOverdue
          ? "font-medium text-destructive"
          : "text-muted-foreground",
      )}
    >
      {shortDay(row.dueDate, locale)}
    </span>
  );
}

export function BrandInvoiceAction({ row }: { row: BrandInvoiceRow }) {
  const { hostedUrl, isUnpaid } = row;
  if (!hostedUrl) return null;

  if (isUnpaid) {
    return (
      <Button asChild size="sm" className="max-md:h-9">
        <a href={hostedUrl} target="_blank" rel="noopener noreferrer">
          Pay invoice
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </Button>
    );
  }

  return (
    <a
      href={hostedUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground transition-colors max-md:min-h-9"
    >
      View
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}
