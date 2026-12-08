import { CheckIcon } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { ConnectStripeButton } from "@/features/creator-app/components/connect-stripe-button";
import type { PayoutSetupState } from "@/features/creator-app/payout-setup";
import { cn } from "@/lib/utils";

type StepStatus = "idle" | "active" | "done" | "attention";

type Step = {
  status: StepStatus;
  title: string;
  hint: string;
  trailing?: React.ReactNode;
};

type CardContent = {
  title: string;
  description: string;
  completed: number;
  steps: [Step, Step];
};

const VERIFY_TITLE = "Stripe verifies your details";

const connectedStep: Step = {
  status: "done",
  title: "Connect with Stripe",
  hint: "Details submitted",
};

const accountCreatedStep: Step = {
  status: "done",
  title: "Connect with Stripe",
  hint: "Account created",
};

const CONTENT: Record<Exclude<PayoutSetupState, "verified">, CardContent> = {
  "not-connected": {
    title: "Set up payouts",
    description: "Two steps before you can be booked on campaigns.",
    completed: 0,
    steps: [
      {
        status: "active",
        title: "Connect with Stripe",
        hint: "Have your ID and bank details ready. About five minutes.",
        trailing: (
          <ConnectStripeButton
            label="Connect with Stripe"
            className="max-md:h-9"
          />
        ),
      },
      {
        status: "idle",
        title: VERIFY_TITLE,
        hint: "Usually within a day. Nothing to do on your side.",
      },
    ],
  },
  pending: {
    title: "Stripe is verifying your details",
    description: "You can be booked on campaigns as soon as this clears.",
    completed: 1,
    steps: [
      connectedStep,
      {
        status: "active",
        title: VERIFY_TITLE,
        hint: "In review. Usually clears within a day.",
        trailing: <InReview />,
      },
    ],
  },
  "action-needed": {
    title: "Finish your Stripe setup",
    description: "Stripe needs more details before it can verify you.",
    completed: 1,
    steps: [
      accountCreatedStep,
      {
        status: "attention",
        title: "Complete your details on Stripe",
        hint: "Usually an ID document or a bank detail. A few minutes.",
        trailing: (
          <ConnectStripeButton
            label="Continue on Stripe"
            className="max-md:h-9"
          />
        ),
      },
    ],
  },
};

export function PayoutSetupCard({
  state,
}: {
  state: Exclude<PayoutSetupState, "verified">;
}) {
  const content = CONTENT[state];

  return (
    <Card
      className={cn(
        "gap-0 py-0 rounded-lg shadow-none hover:shadow-none",
        state === "action-needed" && "border-warning-border",
      )}
    >
      <div className="flex items-start justify-between gap-4 p-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">{content.title}</h2>
          <p className="text-small text-muted-foreground">
            {content.description}
          </p>
        </div>
        <span className="shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums">
          {content.completed} of {content.steps.length}
        </span>
      </div>
      <ol>
        {content.steps.map((step, index) => (
          <StepRow key={step.title} step={step} number={index + 1} />
        ))}
      </ol>
    </Card>
  );
}

function StepRow({ step, number }: { step: Step; number: number }) {
  return (
    <li
      className={cn(
        "flex min-h-14 flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:py-2.5",
        step.status === "idle" && "opacity-55",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <StepBadge status={step.status} number={number} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p
            className={cn(
              "text-small font-medium",
              step.status === "done" && "text-muted-foreground",
            )}
          >
            {step.title}
          </p>
          <p className="text-xs text-muted-foreground">{step.hint}</p>
        </div>
      </div>
      {step.trailing && <div className="pl-8 sm:pl-0">{step.trailing}</div>}
    </li>
  );
}

function StepBadge({ status, number }: { status: StepStatus; number: number }) {
  const base =
    "flex size-5 shrink-0 items-center justify-center rounded-full text-micro font-semibold";

  if (status === "done") {
    return (
      <span className={cn(base, "bg-success text-success-foreground")}>
        <CheckIcon className="size-3" weight="bold" />
      </span>
    );
  }
  if (status === "attention") {
    return (
      <span className={cn(base, "bg-warning text-warning-foreground")}>!</span>
    );
  }
  return (
    <span
      className={cn(
        base,
        "border",
        status === "active"
          ? "border-primary text-primary-text"
          : "text-muted-foreground",
      )}
    >
      {number}
    </span>
  );
}

function InReview() {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-foreground">
      <span className="size-1.5 rounded-full bg-foreground animate-[wait-pulse_2.4s_ease-in-out_infinite] motion-reduce:animate-none" />
      In review
    </span>
  );
}
