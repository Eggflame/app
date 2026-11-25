import { Download } from "lucide-react";
import type { PayoutRow } from "@/features/creator-app/work";
import { formatCurrency, formatDate } from "@/lib/format";

export function PayoutsTable({
  rows,
  locale,
}: {
  rows: PayoutRow[];
  locale: string;
}) {
  return (
    <>
      <ul className="divide-y border-t text-[13px] md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-1.5 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <span className="font-medium">{row.campaignName}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {row.brandName}
                </span>
              </div>
              <span className="shrink-0 font-mono font-medium tabular-nums">
                {formatCurrency(row.amount.amount, row.amount.currency, locale)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="font-mono tabular-nums">
                {formatDate(row.paidAt, { locale })}
              </span>
              {row.invoicePdf && (
                <a
                  href={row.invoicePdf}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 -my-2 items-center gap-1.5 py-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  <Download className="size-3.5" />
                  Invoice
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Date</th>
              <th className="py-2 pr-4 font-medium">Campaign</th>
              <th className="py-2 pr-4 text-right font-medium">Amount</th>
              <th className="py-2 text-right font-medium">
                Self-billed invoice
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-b-0">
                <td className="whitespace-nowrap py-3 pr-4 font-mono tabular-nums">
                  {formatDate(row.paidAt, { locale })}
                </td>
                <td className="py-3 pr-4">
                  <span className="font-medium">{row.campaignName}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {row.brandName}
                  </span>
                </td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums">
                  {formatCurrency(
                    row.amount.amount,
                    row.amount.currency,
                    locale,
                  )}
                </td>
                <td className="py-3 text-right">
                  {row.invoicePdf && (
                    <a
                      href={row.invoicePdf}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                      <Download className="size-3.5" />
                      Invoice
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
