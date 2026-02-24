import { format } from "date-fns";
import { Megaphone } from "lucide-react";
import Link from "next/link";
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

interface Campaign {
  id: string;
  name: string;
  status: string;
  budget: number | null;
  createdAt: Date | string;
}

interface CampaignsTableProps {
  campaigns: (Campaign & {
    brand?: { name: string } | null;
    creator?: { name: string } | null;
  })[];
  /** Column to show in the "Related" column — either the brand or creator */
  relatedLabel: "Brand" | "Creator";
}

export function CampaignsTable({
  campaigns,
  relatedLabel,
}: CampaignsTableProps) {
  if (campaigns.length === 0) {
    return <EmptyState icon={Megaphone} message="No campaigns yet." />;
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>{relatedLabel}</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Budget</TableHead>
            <TableHead className="text-right">Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {campaigns.map((campaign) => {
            const related =
              relatedLabel === "Creator"
                ? campaign.creator?.name
                : campaign.brand?.name;

            return (
              <TableRow key={campaign.id}>
                <TableCell>
                  <Link
                    href={`/admin/campaigns/${campaign.id}`}
                    className="font-medium hover:underline"
                  >
                    {campaign.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {related || "—"}
                </TableCell>
                <TableCell>
                  <StatusBadge status={campaign.status} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {campaign.budget
                    ? `€${campaign.budget.toLocaleString()}`
                    : "—"}
                </TableCell>
                <TableCell className="text-muted-foreground text-right">
                  {format(new Date(campaign.createdAt), "MMM d, yyyy")}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
