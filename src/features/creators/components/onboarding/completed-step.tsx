"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { completeOnboardingAction } from "@/features/creators/actions/onboarding";

export function CompletedStep({ onBack }: { onBack?: () => void }) {
  const router = useRouter();

  const { executeAsync, isPending, hasSucceeded } = useAction(
    completeOnboardingAction,
    {
      onSuccess: () => {
        toast.success("Onboarding complete!");
      },
      onError: () => {
        toast.error("Failed to complete onboarding.");
      },
    },
  );

  const handleComplete = async () => {
    const result = await executeAsync();
    if (result?.data?.success) {
      router.push("/dashboard");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col items-center p-8 text-center pt-12">
        <div className="mb-6 flex items-center justify-center">
          <div className="bg-primary/10 flex size-20 items-center justify-center rounded-full">
            <CheckCircle2 className="text-primary size-10" />
          </div>
        </div>

        <h2 className="text-2xl font-bold">You're All Set!</h2>
        <p className="text-muted-foreground mt-2 max-w-md">
          Your profile is under review. We will notify you once your application
          has been approved and you can start applying to campaigns.
        </p>

        <Button
          className="mt-8 w-full max-w-sm"
          onClick={handleComplete}
          disabled={isPending || hasSucceeded}
        >
          {isPending ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            "Go to Dashboard"
          )}
        </Button>
      </Card>

      <div className="flex gap-3">
        {onBack && !hasSucceeded && (
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
        )}
      </div>
    </div>
  );
}
