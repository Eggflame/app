"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { resendInvitationAction } from "@/features/auth/actions";
import { whenSucceeded } from "@/lib/when-succeeded";

export function InviteButton({
  email,
  sentBefore,
}: {
  email: string;
  sentBefore: boolean;
}) {
  const [sent, setSent] = useState(sentBefore);

  const { executeAsync, isPending } = useAction(resendInvitationAction, {
    onSuccess: () => setSent(true),
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to send invite");
    },
  });

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isPending}
      onClick={() =>
        whenSucceeded(executeAsync({ email }), () =>
          toast.success(`Invite sent to ${email}`),
        )
      }
    >
      {isPending && <SpinnerIcon className="size-4 animate-spin" />}
      {sent ? "Resend invite" : "Send invite"}
    </Button>
  );
}
