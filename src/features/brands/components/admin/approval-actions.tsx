"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminSetApprovalStatusAction } from "@/features/organizations/actions";

export function ApprovalActions({
  organizationId,
  currentStatus,
}: {
  organizationId: string;
  currentStatus: string | null;
}) {
  const router = useRouter();

  const { execute, status } = useAction(adminSetApprovalStatusAction, {
    onSuccess: () => {
      toast.success("Approval status updated");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to update approval status");
    },
  });

  const isPending = status === "executing";

  return (
    <div className="flex items-center gap-3">
      <span className="text-muted-foreground text-sm">
        Status:{" "}
        <span className="font-medium capitalize">{currentStatus ?? "N/A"}</span>
      </span>
      {currentStatus === "pending" && (
        <>
          <Button
            size="sm"
            onClick={() => execute({ organizationId, status: "approved" })}
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Approve
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => execute({ organizationId, status: "rejected" })}
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Reject
          </Button>
        </>
      )}
      {currentStatus === "rejected" && (
        <Button
          size="sm"
          onClick={() => execute({ organizationId, status: "approved" })}
          disabled={isPending}
        >
          {isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : null}
          Approve
        </Button>
      )}
    </div>
  );
}
