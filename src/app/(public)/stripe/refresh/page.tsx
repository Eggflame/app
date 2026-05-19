import { AlertCircle } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function StripeRefreshPage() {
  return (
    <Card>
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-warning/10 text-warning">
          <AlertCircle className="size-6" />
        </div>
        <CardTitle>This onboarding link has expired</CardTitle>
        <CardDescription>
          Stripe onboarding links are single-use and expire after a short
          window.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">
        <p>
          Please contact the Eggflame team and ask for a new onboarding link.
          We&apos;ll send a fresh one over.
        </p>
        <p>You can safely close this tab.</p>
      </CardContent>
    </Card>
  );
}
