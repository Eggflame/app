"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminRetrySelfBilledInvoiceAction } from "@/features/payouts/actions";

interface RetrySelfBilledInvoiceButtonProps {
  payoutId: string;
}

export function RetrySelfBilledInvoiceButton({
  payoutId,
}: RetrySelfBilledInvoiceButtonProps) {
  const router = useRouter();

  const { execute, isPending } = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => {
      toast.success("Self-billed invoice issued");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to retry self-billed invoice");
    },
  });

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => execute({ payoutId })}
      disabled={isPending}
    >
      {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      Retry self-billed invoice
    </Button>
  );
}
