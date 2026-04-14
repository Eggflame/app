"use client";

import { format } from "date-fns";
import { Megaphone } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface CampaignWithPayout {
  id: string;
  name: string;
  status: string;
  createdAt: Date | string;
  brand: { name: string } | null;
  payout: {
    amountEur: number;
    status: "pending" | "completed";
    settledAmount: number | null;
    settledCurrency: string | null;
  } | null;
}

function formatEur(amountCents: number) {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
  }).format(amountCents / 100);
}

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

const statusConfig: Record<string, { label: string; variant: "default" | "info" | "success" | "warning" }> = {
  draft: { label: "Draft", variant: "warning" },
  active: { label: "Active", variant: "info" },
  completed: { label: "Completed", variant: "success" },
};

export function CampaignList({ campaigns }: { campaigns: CampaignWithPayout[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Campaigns</CardTitle>
      </CardHeader>
      <CardContent>
        {campaigns.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            message="No campaigns assigned to you yet"
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Brand</TableHead>
                <TableHead>Payout (EUR)</TableHead>
                <TableHead>Payout Status</TableHead>
                <TableHead>Settled Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((campaign) => {
                const status = statusConfig[campaign.status] ?? {
                  label: campaign.status,
                  variant: "default" as const,
                };

                return (
                  <TableRow key={campaign.id}>
                    <TableCell className="font-medium">
                      {campaign.name}
                    </TableCell>
                    <TableCell>{campaign.brand?.name ?? "—"}</TableCell>
                    <TableCell>
                      {campaign.payout
                        ? formatEur(campaign.payout.amountEur)
                        : "—"}
                    </TableCell>
                    <TableCell>
                      {campaign.payout ? (
                        campaign.payout.status === "completed" ? (
                          <Badge variant="success">Completed</Badge>
                        ) : (
                          <Badge variant="info">Pending</Badge>
                        )
                      ) : (
                        <Badge variant={status.variant}>{status.label}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {campaign.payout?.status === "completed" &&
                      campaign.payout.settledAmount != null &&
                      campaign.payout.settledCurrency ? (
                        <span className="font-medium">
                          {formatCurrency(
                            campaign.payout.settledAmount,
                            campaign.payout.settledCurrency,
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
