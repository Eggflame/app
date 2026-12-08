"use client";

import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";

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
  const { execute, isPending } = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => toast.success("Self-billed invoice issued"),
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to retry self-billed invoice");
    },
  });

  return (
    <Button
      variant="outline"
      size={size}
      onClick={() => execute({ payoutId })}
      disabled={isPending}
    >
      {isPending && <SpinnerIcon className="size-3.5 animate-spin" />}
      {label}
    </Button>
  );
}
