import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface StripeAccountCardProps {
  stripeAccountId: string | null;
  stripeStatus: {
    isDetailsSubmitted: boolean;
    canReceivePayouts: boolean;
    currentlyDue: (string | null | undefined)[];
  } | null;
}

export function StripeAccountCard({
  stripeAccountId,
  stripeStatus,
}: StripeAccountCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Stripe Account</CardTitle>
        <CardDescription>Connected Stripe account details.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              {stripeAccountId ? (
                <Badge variant="success">Connected</Badge>
              ) : (
                <Badge variant="outline">Not connected</Badge>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">Account ID</dt>
            <dd>
              {stripeAccountId ? (
                <a
                  href={`https://dashboard.stripe.com/connect/accounts/${stripeAccountId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
                >
                  {stripeAccountId.slice(0, 18)}...
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span className="text-muted-foreground">Not set</span>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">Onboarding</dt>
            <dd>
              {stripeStatus?.isDetailsSubmitted ? (
                <Badge variant="success">Complete</Badge>
              ) : (
                <Badge variant="warning">Incomplete</Badge>
              )}
            </dd>
          </div>

          {stripeStatus ? (
            <>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Can Receive Payouts</dt>
                <dd>
                  {stripeStatus.canReceivePayouts ? (
                    <Badge variant="success">Yes</Badge>
                  ) : (
                    <Badge variant="destructive">No</Badge>
                  )}
                </dd>
              </div>

              {stripeStatus.currentlyDue.length > 0 && (
                <div>
                  <dt className="text-muted-foreground mb-1">
                    Pending Requirements
                  </dt>
                  <dd>
                    <ul className="list-disc list-inside space-y-0.5 text-muted-foreground">
                      {stripeStatus.currentlyDue
                        .filter((req): req is string => req != null)
                        .map((req) => (
                          <li key={req}>{req}</li>
                        ))}
                    </ul>
                  </dd>
                </div>
              )}
            </>
          ) : stripeAccountId ? (
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">Account Status</dt>
              <dd>
                <span className="text-muted-foreground">
                  Unable to fetch status
                </span>
              </dd>
            </div>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  );
}
