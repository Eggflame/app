"use client";

import {
  getCoreRowModel,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { ReceiptText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { hasAmbiguousCurrencySymbols } from "@/components/shared/money-cell";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatCurrency } from "@/lib/format";
import type { BrandInvoiceRow, UnpaidCurrencyTotal } from "../invoices";
import { BrandPageTitle } from "./brand-headings";
import { createBrandInvoicesColumns } from "./brand-invoices-columns";

const MOBILE_COLUMN_VISIBILITY: VisibilityState = {
  number: false,
  issuedAt: false,
  dueDate: false,
  status: false,
  amountDueCents: false,
};

const DESKTOP_COLUMN_VISIBILITY: VisibilityState = {};

interface BrandInvoicesViewProps {
  rows: BrandInvoiceRow[];
  unpaidTotals: UnpaidCurrencyTotal[];
  defaultCurrency: string;
  locale: string;
}

export function BrandInvoicesView({
  rows,
  unpaidTotals,
  defaultCurrency,
  locale,
}: BrandInvoicesViewProps) {
  const router = useRouter();
  const isMobile = useIsMobile();
  const showCurrencyCode = useMemo(
    () => hasAmbiguousCurrencySymbols(rows.map((row) => row.currency)),
    [rows],
  );
  const columns = useMemo(
    () =>
      createBrandInvoicesColumns({
        showCurrencyCode,
        locale,
        compact: isMobile,
      }),
    [showCurrencyCode, locale, isMobile],
  );
  const columnVisibility = isMobile
    ? MOBILE_COLUMN_VISIBILITY
    : DESKTOP_COLUMN_VISIBILITY;

  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <BrandPageTitle>Invoices</BrandPageTitle>
          <p className="text-sm text-muted-foreground">
            Each campaign has one invoice. Payment runs through Stripe.
          </p>
        </div>

        <div className="sm:text-right">
          <p className="text-xs text-muted-foreground">To pay</p>
          {unpaidTotals.length === 0 ? (
            <p className="font-mono text-2xl/8 font-semibold tabular-nums text-muted-foreground">
              {formatCurrency(0, defaultCurrency, locale)}
            </p>
          ) : (
            <div className="flex flex-col gap-0.5 sm:items-end">
              {unpaidTotals.map((total) => (
                <p
                  key={total.currency}
                  className="font-mono text-2xl/8 font-semibold tabular-nums text-foreground"
                >
                  {formatCurrency(total.totalCents, total.currency, locale)}
                </p>
              ))}
            </div>
          )}
        </div>
      </header>

      <DataTable
        table={table}
        onRowClick={(row) =>
          router.push(`/brand/campaigns/${row.original.campaignId}`)
        }
        emptyState={{
          icon: ReceiptText,
          message: "No invoices yet",
          description: "Invoices appear here once a campaign starts.",
        }}
      />
    </div>
  );
}
