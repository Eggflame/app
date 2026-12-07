import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ConnectStripeButton } from "@/features/creator-app/components/connect-stripe-button";
import { BackButton } from "@/features/creator-app/components/onboarding-step";

const CHECKLIST = [
  { title: "A photo ID", detail: "Passport, ID card or driving licence" },
  { title: "Your bank details", detail: "The IBAN payouts should go to" },
  {
    title: "About five minutes",
    detail: "You come straight back here when done",
  },
];

export function OnboardingPayoutsStep({ onBack }: { onBack: () => void }) {
  return (
    <>
      <div className="flex flex-col gap-4">
        <ul className="border-t border-border/60">
          {CHECKLIST.map((item) => (
            <li
              key={item.title}
              className="flex h-12 items-center justify-between gap-4 border-b border-border/60"
            >
              <span className="text-sm font-medium">{item.title}</span>
              <span className="text-right text-[13px] text-muted-foreground">
                {item.detail}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Stripe verifies your identity and bank account. Eggflame never sees
          your bank login. If the Stripe page times out, come back here and
          click again.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <ConnectStripeButton
          label="Connect with Stripe"
          size="default"
          className="w-full gap-1.5"
        />
        <div className="flex items-center justify-between">
          <BackButton onClick={onBack} />
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
          >
            <Link href="/creator">Do this later</Link>
          </Button>
        </div>
      </div>
    </>
  );
}
