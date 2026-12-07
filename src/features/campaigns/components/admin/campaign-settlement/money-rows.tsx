import { MoneyCell } from "@/components/shared/money-cell";
import { RailFact, RailFacts } from "./rail-card";

export function MoneyRows({
  currency,
  moneyIn,
  moneyOut,
  ourShare,
}: {
  currency: string;
  moneyIn: number;
  moneyOut: number;
  ourShare: number;
}) {
  const rows = [
    ["Invoice total", moneyIn],
    ["Payouts planned", moneyOut],
    ["Our share", ourShare],
  ] as const;
  return (
    <RailFacts>
      {rows.map(([label, amountCents]) => (
        <RailFact key={label} label={label}>
          <MoneyCell
            amountCents={amountCents}
            currency={currency}
            className="text-sm"
          />
        </RailFact>
      ))}
    </RailFacts>
  );
}
