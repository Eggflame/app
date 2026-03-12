"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminSetApprovalStatusAction } from "@/features/organizations/actions/admin";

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
      toast.error(error.serverError || "Failed to update approval status");
    },
  });

  const isPending = status === "executing";

  return (
    <div className="flex items-center gap-3">
      <span className="text-muted-foreground text-sm">
        Status:{" "}
        <span className="font-medium">
          {currentStatus ?? "N/A"}
        </span>
      </span>
      {currentStatus === "pending" && (
        <>
          <Button
            size="sm"
            onClick={() =>
              execute({ organizationId, status: "approved" })
            }
            disabled={isPending}
          >
            Approve
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() =>
              execute({ organizationId, status: "rejected" })
            }
            disabled={isPending}
          >
            Reject
          </Button>
        </>
      )}
      {currentStatus === "rejected" && (
        <Button
          size="sm"
          onClick={() =>
            execute({ organizationId, status: "approved" })
          }
          disabled={isPending}
        >
          Approve
        </Button>
      )}
      {currentStatus === "approved" && (
        <Button
          size="sm"
          variant="destructive"
          onClick={() =>
            execute({ organizationId, status: "rejected" })
          }
          disabled={isPending}
        >
          Reject
        </Button>
      )}
    </div>
  );
}
