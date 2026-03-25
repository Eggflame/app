"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminReleasePayoutAction } from "@/features/invoices/actions";

interface ReleasePayoutButtonProps {
  invoiceId: string;
  creatorName: string;
  creatorAmountFormatted: string;
}

export function ReleasePayoutButton({
  invoiceId,
  creatorName,
  creatorAmountFormatted,
}: ReleasePayoutButtonProps) {
  const router = useRouter();

  const { executeAsync, isPending } = useAction(adminReleasePayoutAction, {
    onSuccess: () => {
      toast.success(`Payout of ${creatorAmountFormatted} released to ${creatorName}`);
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to release payout");
    },
  });

  return (
    <Button
      onClick={() => executeAsync({ invoiceId })}
      disabled={isPending}
    >
      {isPending ? "Releasing…" : `Release ${creatorAmountFormatted} to ${creatorName}`}
    </Button>
  );
}
