"use client";

import { Clock, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { completeBrandOnboardingAction } from "@/features/brands/actions/onboarding";

export function CompletedStep({ onBack }: { onBack?: () => void }) {
  const router = useRouter();

  const { executeAsync, isPending, hasSucceeded } = useAction(
    completeBrandOnboardingAction,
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
      <Card className="p-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="bg-primary/10 flex size-16 items-center justify-center rounded-full">
            <Clock className="text-primary size-8" />
          </div>
          <h2 className="text-xl font-bold">You&apos;re All Set!</h2>
          <p className="text-muted-foreground max-w-md">
            Your brand account is under review. Once approved, you&apos;ll have
            full access to the platform to create campaigns and work with
            creators.
          </p>
        </div>
      </Card>

      <div className="flex gap-3">
        {onBack && !hasSucceeded && (
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
        )}
        <Button
          className="flex-1"
          onClick={handleComplete}
          disabled={isPending || hasSucceeded}
        >
          {isPending ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            "Go to Dashboard"
          )}
        </Button>
      </div>
    </div>
  );
}
