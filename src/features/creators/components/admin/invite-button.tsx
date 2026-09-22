"use client";

import { Loader2, Send } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resendInvitationAction } from "@/features/auth/actions";

export function InviteButton({
  email,
  sentBefore,
}: {
  email: string;
  sentBefore: boolean;
}) {
  const [sent, setSent] = useState(sentBefore);

  const { execute, isPending } = useAction(resendInvitationAction, {
    onSuccess: () => {
      setSent(true);
      toast.success(`Invite sent to ${email}`);
    },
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
      onClick={() => execute({ email })}
    >
      {isPending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <Send data-icon="inline-start" />
      )}
      {sent ? "Resend invite" : "Send invite"}
    </Button>
  );
}
