import { format } from "date-fns";
import { ExternalLink, Receipt } from "lucide-react";
import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getInvoiceById, toEnrichedInvoice } from "@/features/invoices/db";
import { ReleaseSinglePayoutButton } from "@/features/payouts/components/admin/release-single-payout-button";
import { getPayoutsByCampaignId, toEnrichedPayouts } from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

export default async function AdminInvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const invoice = await getInvoiceById(id);

  if (!invoice) {
    notFound();
  }

  const enriched = toEnrichedInvoice(invoice);

  // Fetch payouts for this campaign
  const rawPayouts = await getPayoutsByCampaignId(invoice.campaignId);
  const payouts = rawPayouts.length > 0 ? toEnrichedPayouts(rawPayouts) : [];

  const hasUnreleasedPayouts = payouts.some((p) => !p.transfer);

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={enriched.brand.name} />
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
          <Receipt className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Invoice Details
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {enriched.brand.name} · {enriched.campaign.name}
          </p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Invoice Info */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              Invoice
              <Badge
                variant={
                  enriched.status === "paid"
                    ? "success"
                    : enriched.status === "open"
                      ? "info"
                      : "warning"
                }
                className="capitalize"
              >
                {enriched.status}
              </Badge>
            </CardTitle>
            <CardDescription>
              {enriched.description || "No description"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Brand</span>
              <span className="font-medium">{enriched.brand.name}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Campaign</span>
              <span className="font-medium">{enriched.campaign.name}</span>
            </div>
            <Separator />
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Total Amount</span>
              <span className="font-medium">
                {formatCurrency(enriched.amountDue, enriched.currency)}
              </span>
            </div>
            <Separator />
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Created</span>
              <span>{format(new Date(enriched.createdAt), "MMM d, yyyy")}</span>
            </div>
            {enriched.dueDate && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Due Date</span>
                <span>{format(new Date(enriched.dueDate), "MMM d, yyyy")}</span>
              </div>
            )}
            {enriched.paidAt && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Paid At</span>
                <span>
                  {format(new Date(enriched.paidAt), "MMM d, yyyy HH:mm")}
                </span>
              </div>
            )}
            {enriched.hostedInvoiceUrl && (
              <a
                href={enriched.hostedInvoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                View on Stripe <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </CardContent>
        </Card>

        {/* Payout Card */}
        <Card>
          <CardHeader>
            <CardTitle>Payouts</CardTitle>
            <CardDescription>
              {payouts.length === 0
                ? "No payout records for this campaign."
                : payouts.every((p) => p.transfer)
                  ? "All payouts have been released."
                  : enriched.status === "paid"
                    ? "Invoice is paid. You can release payouts to creators."
                    : "Payouts will become available after the invoice is paid."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {payouts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No creator payouts linked to this campaign.
              </p>
            ) : (
              <div className="space-y-3">
                {payouts.map((payout) => {
                  const amount = payout.lineItem?.amount ?? 0;
                  const canRelease =
                    enriched.status === "paid" &&
                    !payout.transfer &&
                    amount > 0;

                  return (
                    <div
                      key={payout.id}
                      className="flex items-center justify-between text-sm border-b pb-3 last:border-0 last:pb-0"
                    >
                      <div>
                        <span className="font-medium">
                          {payout.creator.name}
                        </span>
                        {payout.lineItem && (
                          <span className="text-muted-foreground ml-2">
                            {formatCurrency(amount, enriched.currency)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {payout.transfer ? (
                          <Badge variant="success">Released</Badge>
                        ) : (
                          <Badge variant="outline">Pending</Badge>
                        )}
                        {canRelease && (
                          <ReleaseSinglePayoutButton
                            payoutId={payout.id}
                            creatorName={payout.creator.name}
                            amountFormatted={formatCurrency(
                              amount,
                              enriched.currency,
                            )}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
