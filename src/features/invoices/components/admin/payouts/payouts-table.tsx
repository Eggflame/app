import { Receipt } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { PayoutsDataTable } from "./data-table";

interface PayoutsTableProps {
  data: EnrichedInvoice[];
}

export function PayoutsTable({ data }: PayoutsTableProps) {
  if (data.length === 0) {
    return <EmptyState icon={Receipt} message="No invoices yet." />;
  }

  return <PayoutsDataTable data={data} />;
}
