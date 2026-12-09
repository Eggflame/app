import { MoneyCell } from "@/components/shared/money-cell";
import type { Cents } from "@/lib/money";
import { RailFact, RailFacts } from "./rail-card";

export function MoneyRows({
  currency,
  moneyIn,
  moneyOut,
  ourShare,
}: {
  currency: string;
  moneyIn: Cents;
  moneyOut: Cents;
  ourShare: Cents;
}) {
  const rows = [
    ["Invoice total", moneyIn, "text-base font-medium"],
    ["Payouts planned", moneyOut, "text-sm text-muted-foreground"],
    ["Our share", ourShare, "text-sm text-muted-foreground"],
  ] as const;
  return (
    <RailFacts>
      {rows.map(([label, amountCents, className]) => (
        <RailFact key={label} label={label}>
          <MoneyCell
            amountCents={amountCents}
            currency={currency}
            className={className}
          />
        </RailFact>
      ))}
    </RailFacts>
  );
}
