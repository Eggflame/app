import type { AdminPayoutRow } from "./columns";
import { PayoutsDataTable } from "./data-table";

interface PayoutsTableProps {
  data: AdminPayoutRow[];
}

export function PayoutsTable({ data }: PayoutsTableProps) {
  return <PayoutsDataTable data={data} />;
}
