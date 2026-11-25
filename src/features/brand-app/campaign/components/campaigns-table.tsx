"use client";

import { Megaphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/shared/empty-state";
import { Placeholder } from "@/components/shared/placeholder";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { BrandCampaignListRow } from "@/features/brand-app/campaign/view-model";
import { formatTargetDate } from "@/features/brand-app/campaign-period";

const INTERACTIVE_SELECTORS =
  "a, button, input, select, textarea, [role='checkbox'], [role='menuitem']";

export function CampaignsTable({
  rows,
  locale,
}: {
  rows: readonly BrandCampaignListRow[];
  locale: string;
}) {
  const router = useRouter();

  const handleRowClick = (campaignId: string) => {
    router.push(`/brand/campaigns/${campaignId}`);
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        variant="page"
        icon={Megaphone}
        message="No campaigns yet"
        description="Your active and completed campaigns will appear here."
      />
    );
  }

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-card">
      <Table className="max-md:table-fixed md:min-w-[640px]">
        <TableHeader className="bg-transparent">
          <TableRow className="hover:bg-transparent">
            <TableHead>Campaign</TableHead>
            <TableHead className="hidden md:table-cell">
              Target go-live
            </TableHead>
            <TableHead className="hidden md:table-cell">Creators</TableHead>
            <TableHead className="max-md:w-32 pr-5">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const targetDate = formatTargetDate(row.targetDateIso, locale);
            return (
              <TableRow
                key={row.id}
                tabIndex={0}
                className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                onClick={(event) => {
                  const target = event.target as HTMLElement;
                  if (target.closest(INTERACTIVE_SELECTORS)) return;
                  handleRowClick(row.id);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  const target = event.target as HTMLElement;
                  if (target.closest(INTERACTIVE_SELECTORS)) return;
                  event.preventDefault();
                  handleRowClick(row.id);
                }}
              >
                <TableCell className="py-3.5">
                  <div className="truncate font-medium text-foreground">
                    {row.name}
                  </div>
                  {row.postsPublished.total > 0 && (
                    <div className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">
                      {row.postsPublished.published} of{" "}
                      {row.postsPublished.total} posts published
                    </div>
                  )}
                </TableCell>
                <TableCell className="hidden text-muted-foreground tabular-nums md:table-cell">
                  {targetDate}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {row.creators.length > 0 ? (
                    row.creators.join(", ")
                  ) : (
                    <Placeholder tone="muted" />
                  )}
                </TableCell>
                <TableCell className="pr-5">
                  <StatusBadge status={row.status} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
