"use client";

import { useTable } from "@tanstack/react-table";
import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import {
  hasAmbiguousCurrencySymbols,
  MoneyCell,
} from "@/components/shared/money-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatCurrency } from "@/lib/format";
import { dataTableFeatures } from "@/lib/table-features";
import type { BrandInvoiceRow, UnpaidCurrencyTotal } from "../invoices";
import { BrandPageTitle } from "./brand-headings";
import {
  BrandInvoiceAction,
  BrandInvoiceDue,
  createBrandInvoicesColumns,
} from "./brand-invoices-columns";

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
  const showCurrencyCode = useMemo(
    () => hasAmbiguousCurrencySymbols(rows.map((row) => row.currency)),
    [rows],
  );
  const columns = useMemo(
    () =>
      createBrandInvoicesColumns({
        showCurrencyCode,
        locale,
      }),
    [showCurrencyCode, locale],
  );

  const table = useTable({
    features: dataTableFeatures,
    data: rows,
    columns,
    getRowId: (row) => row.id,
    // This list shows every row. The shared features include a paginated row model.
    manualPagination: true,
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

      {rows.length > 0 && (
        <ul className="divide-y rounded-lg border lg:hidden">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex items-start justify-between gap-3 px-4 py-3.5"
            >
              <div className="min-w-0 space-y-1.5">
                <Link
                  href={`/brand/campaigns/${row.campaignId}`}
                  className="block line-clamp-2 font-medium text-foreground wrap-anywhere"
                >
                  {row.campaignName}
                </Link>
                <StatusBadge status={row.status} kind="brandInvoice" />
                {(row.number || row.dueDate) && (
                  <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    {row.number && (
                      <span className="font-mono tabular-nums wrap-anywhere">
                        {row.number}
                      </span>
                    )}
                    {row.dueDate && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        Due
                        <BrandInvoiceDue row={row} locale={locale} />
                      </span>
                    )}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <MoneyCell
                  amountCents={row.amountDueCents}
                  currency={row.currency}
                  showCurrencyCode={showCurrencyCode}
                  locale={locale}
                />
                <BrandInvoiceAction row={row} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <DataTable
        className={rows.length > 0 ? "max-lg:hidden" : undefined}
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
