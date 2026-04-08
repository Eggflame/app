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
import { enrichInvoice, getInvoiceById } from "@/features/invoices/db";
import { enrichPayout, getPayoutByCampaignId } from "@/features/payouts/db";
import { ReleasePayoutButton } from "@/features/payouts/components/admin/release-payout-button";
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

  const enriched = await enrichInvoice(invoice);

  // Fetch payout for this campaign
  const rawPayout = await getPayoutByCampaignId(invoice.campaignId);
  const payout = rawPayout ? await enrichPayout(rawPayout) : null;

  const feeRate = payout?.platformFeeRate ?? 0;
  const platformFeeCents = Math.round(enriched.amountDue * (feeRate / 100));
  const creatorAmountCents = enriched.amountDue - platformFeeCents;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride
        segment={id}
        label={`${enriched.brand.name} → ${enriched.creator.name}`}
      />
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
          <Receipt className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Invoice Details
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {enriched.brand.name} → {enriched.creator.name}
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
              <span className="text-muted-foreground">Creator</span>
              <span className="font-medium">{enriched.creator.name}</span>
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
            {payout && (
              <>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    Platform Fee ({feeRate}%)
                  </span>
                  <span>
                    {formatCurrency(platformFeeCents, enriched.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-medium">
                  <span>Creator Receives</span>
                  <span>
                    {formatCurrency(creatorAmountCents, enriched.currency)}
                  </span>
                </div>
              </>
            )}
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
            <CardTitle>Payout</CardTitle>
            <CardDescription>
              {payout?.transfer
                ? "Payout has been released to the creator."
                : enriched.status === "paid"
                  ? "Invoice is paid. You can release the payout to the creator."
                  : "Payout will become available after the invoice is paid."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {payout?.transfer ? (
              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="font-medium">
                    {formatCurrency(
                      payout.transfer.amount,
                      payout.transfer.currency,
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Released</span>
                  <span>
                    {format(
                      new Date(payout.transfer.created),
                      "MMM d, yyyy HH:mm",
                    )}
                  </span>
                </div>
                <Badge className="success">Released</Badge>
              </div>
            ) : enriched.status === "paid" ? (
              <ReleasePayoutButton
                invoiceId={enriched.id}
                creatorName={enriched.creator.name}
                creatorAmountFormatted={formatCurrency(
                  creatorAmountCents,
                  enriched.currency,
                )}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Waiting for brand to pay the invoice…
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
