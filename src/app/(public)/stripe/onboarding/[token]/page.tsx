import { AlertCircle, CheckCircle2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getCreatorForOnboarding } from "@/features/creators/db";
import { verifyOnboardingToken } from "@/lib/onboarding-token";
import { OnboardingSetupButton } from "./onboarding-setup-button";

/**
 * Stable, ~30-day creator onboarding page. The admin sends this URL; the
 * creator opens it whenever they get around to it. The short-lived Stripe
 * Account Link is minted just-in-time when they click the setup button, so it
 * is never expired by the time they reach Stripe.
 *
 * Gating uses the denormalized `stripeVerified` flag only — no live Stripe API
 * call on page load.
 *
 * On the token itself we distinguish expired from invalid: `expired` is only
 * reachable after the HMAC signature already verified, so it can't be reached
 * without a token the server genuinely signed — surfacing "this link expired"
 * leaks nothing and is the better UX. Everything past verification (missing
 * creator / Stripe account) stays a generic error so we don't leak account
 * state to anyone holding the URL.
 */
export default async function StripeOnboardingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const verified = verifyOnboardingToken(token);
  if (!verified.ok) {
    return <OnboardingError expired={verified.reason === "expired"} />;
  }

  const creator = await getCreatorForOnboarding(verified.creatorId);
  if (!creator?.stripeAccountId) {
    return <OnboardingError />;
  }

  if (creator.stripeVerified) {
    return (
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-success/10 text-success">
            <CheckCircle2 className="size-6" />
          </div>
          <CardTitle>Your payment account is all set up</CardTitle>
          <CardDescription>
            There&apos;s nothing more for you to do here. You can safely close
            this tab.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle>Set up your payment account</CardTitle>
        <CardDescription>
          {creator.organization.name} uses Stripe to send your payouts securely.
          This takes a few minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Click below and we&apos;ll take you straight into Stripe to enter your
          details.
        </p>
        <OnboardingSetupButton token={token} />
      </CardContent>
    </Card>
  );
}

function OnboardingError({ expired = false }: { expired?: boolean }) {
  return (
    <Card>
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-warning/10 text-warning">
          <AlertCircle className="size-6" />
        </div>
        <CardTitle>
          {expired ? "This link has expired" : "This link isn't valid"}
        </CardTitle>
        <CardDescription>
          {expired
            ? "This onboarding link has expired. Please contact the Eggflame team and ask for a new one."
            : "This onboarding link can't be used. Please contact the Eggflame team and ask for a new one."}
        </CardDescription>
      </CardHeader>
      <CardContent className="text-center text-sm text-muted-foreground">
        You can safely close this tab.
      </CardContent>
    </Card>
  );
}
