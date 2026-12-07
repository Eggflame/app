import { formatDate } from "@/lib/format";
import { RailFact, RailFacts } from "./rail-card";

export function InvoiceFacts({
  referenceId,
  paymentTermsDays,
  dueDate,
  paid,
  locale,
}: {
  referenceId: string | null;
  paymentTermsDays: number;
  dueDate: Date | null;
  paid: boolean;
  locale: string;
}) {
  return (
    <RailFacts>
      {referenceId && (
        <RailFact label="Reference">
          <span className="font-mono text-xs">{referenceId}</span>
        </RailFact>
      )}
      <RailFact label="Payment terms">
        {paymentTermsDays} {paymentTermsDays === 1 ? "day" : "days"}
      </RailFact>
      {dueDate && !paid && (
        <RailFact label="Due">{formatDate(dueDate, { locale })}</RailFact>
      )}
    </RailFacts>
  );
}
