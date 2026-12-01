import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import type { PayoutRow } from "@/features/creator-app/work";

const HEAD_CLASS =
  "py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground";
const HEAD_LEFT = `${HEAD_CLASS} pr-4 text-left`;
const HEAD_RIGHT = `${HEAD_CLASS} text-right`;

const INVOICE_LINK_CLASS =
  "inline-flex items-center text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline";

export function PayoutsTable({
  rows,
  locale,
}: {
  rows: PayoutRow[];
  locale: string;
}) {
  return (
    <>
      <ul className="divide-y border-t text-[13px] lg:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-1.5 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <IdentityCell
                primary={row.campaignName}
                secondary={row.brandName}
                overflow="wrap"
                className="flex-1"
              />
              <MoneyCell
                amountCents={row.amount.amount}
                currency={row.amount.currency}
                locale={locale}
                className="shrink-0 font-medium"
              />
            </div>
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="whitespace-nowrap">
                Paid <DateCell date={row.paidAt} locale={locale} />
              </span>
              {row.invoicePdf && (
                <a
                  href={row.invoicePdf}
                  target="_blank"
                  rel="noreferrer"
                  className={`${INVOICE_LINK_CLASS} -my-2 min-h-9 py-2`}
                >
                  Invoice
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead>
            <tr className="border-b">
              <th className={HEAD_LEFT}>Campaign</th>
              <th className={HEAD_LEFT}>Paid</th>
              <th className={HEAD_LEFT}>Self-billed invoice</th>
              <th className={HEAD_RIGHT}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-b-0">
                <td className="py-3 pr-4 align-top">
                  <IdentityCell
                    primary={row.campaignName}
                    secondary={row.brandName}
                    overflow="wrap"
                  />
                </td>
                <td className="py-3 pr-4 align-top whitespace-nowrap">
                  <DateCell date={row.paidAt} locale={locale} />
                </td>
                <td className="py-3 pr-4 align-top">
                  {row.invoicePdf && (
                    <a
                      href={row.invoicePdf}
                      target="_blank"
                      rel="noreferrer"
                      className={INVOICE_LINK_CLASS}
                    >
                      Invoice
                    </a>
                  )}
                </td>
                <td className="py-3 align-top whitespace-nowrap">
                  <MoneyCell
                    amountCents={row.amount.amount}
                    currency={row.amount.currency}
                    locale={locale}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
