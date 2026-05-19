import { CheckCircle2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function StripeReturnPage() {
  return (
    <Card>
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-success/10 text-success">
          <CheckCircle2 className="size-6" />
        </div>
        <CardTitle>Thanks — your information was submitted</CardTitle>
        <CardDescription>
          Stripe is reviewing the details you provided. There&apos;s nothing
          more for you to do here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">
        <p>
          Once Stripe finishes verifying your account, the Eggflame team will
          enable payouts and invoicing on their side. You&apos;ll be in touch
          shortly.
        </p>
        <p>You can safely close this tab.</p>
      </CardContent>
    </Card>
  );
}
