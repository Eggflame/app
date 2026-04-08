import type { EnrichedInvoice } from "@/features/invoices/db";
import { PayoutsDataTable } from "./data-table";

interface PayoutsTableProps {
  data: EnrichedInvoice[];
}

export function PayoutsTable({ data }: PayoutsTableProps) {
  return <PayoutsDataTable data={data} />;
}
