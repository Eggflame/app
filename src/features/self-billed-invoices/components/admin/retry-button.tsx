"use client";

import { Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";

interface RetrySelfBilledInvoiceButtonProps {
  payoutId: string;
  label?: string;
  size?: React.ComponentProps<typeof Button>["size"];
}

export function RetrySelfBilledInvoiceButton({
  payoutId,
  label = "Retry self-billed invoice",
  size = "sm",
}: RetrySelfBilledInvoiceButtonProps) {
  const { refresh, isRefreshing } = useRefreshTransition();

  const { execute, isPending } = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => {
      toast.success("Self-billed invoice issued");
      refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to retry self-billed invoice");
    },
  });

  const pending = isPending || isRefreshing;

  return (
    <Button
      variant="outline"
      size={size}
      onClick={() => execute({ payoutId })}
      disabled={pending}
    >
      {pending && <Loader2 className="size-3.5 animate-spin" />}
      {label}
    </Button>
  );
}
