import type { PayoutRow } from "./columns";
import { PayoutsDataTable } from "./data-table";

interface PayoutsTableProps {
  data: PayoutRow[];
}

export function PayoutsTable({ data }: PayoutsTableProps) {
  return <PayoutsDataTable data={data} />;
}
