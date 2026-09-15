import { RailFact, RailFacts } from "./rail-card";

export function InvoiceFacts({
  referenceId,
  paymentTermsDays,
}: {
  referenceId: string | null;
  paymentTermsDays: number;
}) {
  return (
    <RailFacts>
      {referenceId && (
        <RailFact label="Reference">
          <span className="font-mono text-xs">{referenceId}</span>
        </RailFact>
      )}
      <RailFact label="Payment terms">{paymentTermsDays} days</RailFact>
    </RailFacts>
  );
}
