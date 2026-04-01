"use client";

import { FileText } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { EnrichedInvoice } from "@/features/invoices/db";

interface RecentInvoicesCardProps {
  invoices: EnrichedInvoice[];
}

function invoiceStatusVariant(status: string) {
  switch (status) {
    case "paid":
      return "success" as const;
    case "open":
      return "warning" as const;
    case "void":
    case "uncollectible":
      return "destructive" as const;
    default:
      return "secondary" as const;
  }
}

export function RecentInvoicesCard({ invoices }: RecentInvoicesCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent Invoices</CardTitle>
      </CardHeader>
      <CardContent>
        {invoices.length === 0 ? (
          <EmptyState icon={FileText} message="No invoices yet" />
        ) : (
          <div className="space-y-3">
            {invoices.map((invoice) => (
              <div
                key={invoice.id}
                className="flex items-center justify-between gap-2 rounded-lg border p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {invoice.description ?? invoice.campaign?.name ?? "Invoice"}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    €
                    {(invoice.amountDue / 100).toLocaleString("de-DE", {
                      minimumFractionDigits: 2,
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={invoiceStatusVariant(invoice.status)}>
                    {invoice.status}
                  </Badge>
                  {invoice.status === "open" && invoice.hostedInvoiceUrl && (
                    <a
                      href={invoice.hostedInvoiceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-medium transition-colors"
                    >
                      Pay
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
