import { format } from "date-fns";
import { FileText } from "lucide-react";
import { EmptyState } from "@/components/admin/shared/empty-state";
import { StatusBadge } from "@/components/admin/shared/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Deliverable {
  id: string;
  title: string;
  status: string;
  amount: number | null;
  dueDate: Date | string | null;
  campaign: { name: string } | null;
  channel: { platform: string; handle: string } | null;
}

interface DeliverablesTableProps {
  deliverables: Deliverable[];
}

export function DeliverablesTable({ deliverables }: DeliverablesTableProps) {
  if (deliverables.length === 0) {
    return <EmptyState icon={FileText} message="No deliverables yet." />;
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Campaign</TableHead>
            <TableHead>Channel</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead className="text-right">Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliverables.map((deliverable) => (
            <TableRow key={deliverable.id}>
              <TableCell className="font-medium">{deliverable.title}</TableCell>
              <TableCell className="text-muted-foreground">
                {deliverable.campaign?.name || "—"}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {deliverable.channel
                  ? `${deliverable.channel.platform} · ${deliverable.channel.handle}`
                  : "—"}
              </TableCell>
              <TableCell>
                <StatusBadge status={deliverable.status} />
              </TableCell>
              <TableCell className="text-muted-foreground">
                {deliverable.amount
                  ? `€${deliverable.amount.toLocaleString()}`
                  : "—"}
              </TableCell>
              <TableCell className="text-muted-foreground text-right">
                {deliverable.dueDate
                  ? format(new Date(deliverable.dueDate), "MMM d, yyyy")
                  : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
