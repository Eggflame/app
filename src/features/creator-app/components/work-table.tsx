import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { StateCell } from "@/components/shared/state-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import type { WorkRow } from "@/features/creator-app/work";
import type { WorkStatus } from "@/features/creator-app/work-status";
import { UTC_DATE_FORMAT_OPTIONS } from "@/features/deliverables/deadline";
import { formatDate } from "@/lib/format";

const HEAD_CLASS =
  "py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground";
const HEAD_LEFT = `${HEAD_CLASS} pr-4 text-left`;
const HEAD_RIGHT = `${HEAD_CLASS} text-right`;

export function WorkTable({
  rows,
  locale,
}: {
  rows: WorkRow[];
  locale: string;
}) {
  return (
    <>
      <ul className="divide-y border-t text-[13px] lg:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-1.5 py-3.5">
            <IdentityCell
              primary={row.campaignName}
              secondary={row.brandName}
              overflow="wrap"
            />
            <p className="text-muted-foreground wrap-anywhere">
              {row.deliverable}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-0.5">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                <StatusBadge status={row.status.kind} kind="work" />
                <WorkDetail row={row} locale={locale} />
              </div>
              <MoneyCell
                amountCents={row.amount.amount}
                currency={row.amount.currency}
                locale={locale}
                className="ml-auto shrink-0 font-medium"
              />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b">
              <th className={`${HEAD_LEFT} w-[30%]`}>Campaign</th>
              <th className={HEAD_LEFT}>Deliverable</th>
              <th className={HEAD_LEFT}>Deadline</th>
              <th className={HEAD_LEFT}>Status</th>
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
                <td className="py-3 pr-4 align-top text-muted-foreground wrap-anywhere">
                  {row.deliverable}
                </td>
                <td className="py-3 pr-4 align-top whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    <DateCell
                      date={row.deadline}
                      locale={locale}
                      options={UTC_DATE_FORMAT_OPTIONS}
                    />
                    {row.isOverdue && <StatusBadge status="overdue" />}
                  </span>
                </td>
                <td className="py-3 pr-4 align-top whitespace-nowrap">
                  <StateCell status={row.status.kind} kind="work">
                    {row.status.kind === "paid" && (
                      <PaidDetail status={row.status} locale={locale} />
                    )}
                  </StateCell>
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

function shortDate(date: Date, locale: string): string {
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
  return formatDate(date, { locale, year: sameYear ? undefined : "numeric" });
}

function WorkDetail({ row, locale }: { row: WorkRow; locale: string }) {
  if (row.status.kind === "paid") {
    return (
      <span className="text-xs text-muted-foreground">
        <PaidDetail status={row.status} locale={locale} />
      </span>
    );
  }
  if (!row.deadline) return null;
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
      <span className="whitespace-nowrap">
        Due{" "}
        <DateCell
          date={row.deadline}
          locale={locale}
          options={UTC_DATE_FORMAT_OPTIONS}
        />
      </span>
      {row.isOverdue && <StatusBadge status="overdue" />}
    </span>
  );
}

function PaidDetail({
  status,
  locale,
}: {
  status: Extract<WorkStatus, { kind: "paid" }>;
  locale: string;
}) {
  return (
    <span className="whitespace-nowrap">
      {shortDate(status.paidAt, locale)}
      {status.invoicePdf && (
        <>
          {" · "}
          <a
            href={status.invoicePdf}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center underline-offset-2 hover:text-foreground hover:underline max-lg:-my-2 max-lg:min-h-9 max-lg:py-2"
          >
            Invoice
          </a>
        </>
      )}
    </span>
  );
}
