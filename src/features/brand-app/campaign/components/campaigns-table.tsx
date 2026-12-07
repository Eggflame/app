"use client";

import { useRouter } from "next/navigation";
import { CampaignsIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { IdentityCell } from "@/components/shared/identity-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { TextCell } from "@/components/shared/text-cell";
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
        icon={CampaignsIcon}
        message="No campaigns yet"
        description="Your active and completed campaigns will appear here."
      />
    );
  }

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-card">
      <Table className="table-fixed lg:min-w-[640px]">
        <TableHeader className="bg-transparent">
          <TableRow className="hover:bg-transparent">
            <TableHead>Campaign</TableHead>
            <TableHead className="w-32">Status</TableHead>
            <TableHead className="hidden w-[220px] lg:table-cell">
              Creators
            </TableHead>
            <TableHead className="hidden w-[140px] pr-5 lg:table-cell">
              Target go-live
            </TableHead>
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
                  <IdentityCell
                    primary={row.name}
                    secondary={
                      row.postsPublished.total > 0
                        ? `${row.postsPublished.published} of ${row.postsPublished.total} ${row.postsPublished.total === 1 ? "post" : "posts"} published`
                        : null
                    }
                    secondaryClassName="tabular-nums"
                  />
                </TableCell>
                <TableCell>
                  <StatusBadge status={row.status} kind="campaign" />
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <TextCell>{row.creators.join(", ")}</TextCell>
                </TableCell>
                <TableCell className="hidden pr-5 text-muted-foreground tabular-nums lg:table-cell">
                  {targetDate}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
