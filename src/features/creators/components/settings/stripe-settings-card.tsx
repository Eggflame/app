"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createDashboardLinkAction } from "@/features/creators/actions";

interface StripeSettingsCardProps {
  isVerified: boolean;
}

export function StripeSettingsCard({ isVerified }: StripeSettingsCardProps) {
  const { executeAsync, isPending } = useAction(createDashboardLinkAction, {
    onSuccess: ({ data }) => {
      if (data?.url) {
        window.open(data.url, "_blank");
      }
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to open Stripe dashboard");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Stripe</CardTitle>
        <CardDescription>
          Manage your connected Stripe account for receiving payouts.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Account status
            </span>
            {isVerified ? (
              <Badge variant="success">Verified</Badge>
            ) : (
              <Badge variant="warning">Incomplete</Badge>
            )}
          </div>

          <Button
            variant="outline"
            onClick={() => executeAsync()}
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="mr-2 h-4 w-4" />
            )}
            Open Stripe dashboard
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
