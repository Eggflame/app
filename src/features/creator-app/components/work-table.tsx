import { DateCell } from "@/components/shared/date-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import type { WorkRow } from "@/features/creator-app/work";
import type { WorkStatus } from "@/features/creator-app/work-status";
import { UTC_DATE_FORMAT_OPTIONS } from "@/features/deliverables/deadline";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<WorkStatus["kind"], string> = {
  pending: "Pending",
  processing: "Processing",
  paid: "Paid",
};

export function WorkTable({
  rows,
  locale,
}: {
  rows: WorkRow[];
  locale: string;
}) {
  return (
    <>
      <ul className="divide-y border-t text-[13px] md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-1.5 py-3.5">
            <div className="min-w-0">
              <span className="font-medium">{row.campaignName}</span>
              <span className="text-muted-foreground"> · {row.brandName}</span>
            </div>
            <p className="text-muted-foreground">{row.deliverable}</p>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-0.5">
              <span className="inline-flex items-center gap-2 text-xs">
                <DateCell
                  date={row.deadline}
                  locale={locale}
                  options={UTC_DATE_FORMAT_OPTIONS}
                  className="font-mono tabular-nums"
                />
                {row.isOverdue && <StatusBadge status="overdue" />}
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono font-medium tabular-nums">
                  {formatCurrency(
                    row.amount.amount,
                    row.amount.currency,
                    locale,
                  )}
                </span>
                <WorkStatusLabel status={row.status} />
              </div>
            </div>
            {row.status.kind === "paid" && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-mono tabular-nums">
                  {formatDate(row.status.paidAt, { locale, year: undefined })}
                </span>
                {row.status.invoicePdf && (
                  <a
                    href={row.status.invoicePdf}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-9 -my-2 items-center py-2 underline-offset-2 hover:text-foreground hover:underline"
                  >
                    Invoice
                  </a>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[560px] text-[13px]">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Campaign</th>
              <th className="py-2 pr-4 font-medium">Deliverable</th>
              <th className="py-2 pr-4 font-medium">Deadline</th>
              <th className="py-2 pr-4 text-right font-medium">Amount</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 text-right font-medium">Paid</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-b-0">
                <td className="py-3 pr-4">
                  <span className="font-medium">{row.campaignName}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {row.brandName}
                  </span>
                </td>
                <td className="py-3 pr-4 text-muted-foreground">
                  {row.deliverable}
                </td>
                <td className="py-3 pr-4 whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    <DateCell
                      date={row.deadline}
                      locale={locale}
                      options={UTC_DATE_FORMAT_OPTIONS}
                      className="font-mono tabular-nums"
                    />
                    {row.isOverdue && <StatusBadge status="overdue" />}
                  </span>
                </td>
                <td className="py-3 pr-4 text-right font-mono tabular-nums">
                  {formatCurrency(
                    row.amount.amount,
                    row.amount.currency,
                    locale,
                  )}
                </td>
                <td className="py-3 pr-4">
                  <WorkStatusLabel status={row.status} />
                </td>
                <td className="py-3 text-right text-xs text-muted-foreground">
                  {row.status.kind === "paid" && (
                    <PaidCell status={row.status} locale={locale} />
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

function PaidCell({
  status,
  locale,
}: {
  status: Extract<WorkStatus, { kind: "paid" }>;
  locale: string;
}) {
  return (
    <span className="whitespace-nowrap">
      <span className="font-mono tabular-nums">
        {formatDate(status.paidAt, { locale, year: undefined })}
      </span>
      {status.invoicePdf && (
        <>
          {" · "}
          <a
            href={status.invoicePdf}
            target="_blank"
            rel="noreferrer"
            className="underline-offset-2 hover:text-foreground hover:underline"
          >
            Invoice
          </a>
        </>
      )}
    </span>
  );
}

export function WorkStatusLabel({ status }: { status: WorkStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap",
        status.kind === "pending" && "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          status.kind === "pending" && "bg-muted-foreground/50",
          status.kind === "processing" &&
            "bg-foreground animate-[wait-pulse_2.4s_ease-in-out_infinite] motion-reduce:animate-none",
          status.kind === "paid" && "bg-success",
        )}
      />
      {STATUS_LABEL[status.kind]}
    </span>
  );
}
