"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { CheckIcon, SpinnerIcon } from "@/components/icons";
import { PageTitle } from "@/components/shared/page-title";
import { TextLink } from "@/components/shared/text-link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { requestInvitationLinkAction } from "@/features/auth/actions";

export function InvitationExpiredCard({ email }: { email: string | null }) {
  const [sent, setSent] = useState(false);

  const { execute, isPending } = useAction(requestInvitationLinkAction, {
    onSuccess: () => setSent(true),
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to send a new link");
    },
  });

  return (
    <Card>
      <CardHeader>
        <PageTitle>This invitation has expired</PageTitle>
        <CardDescription>
          {email
            ? `Invitation links work for 7 days and only once. We can send a fresh one to ${email}.`
            : "Invitation links work for 7 days and only once. Ask the person who invited you for a new one."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
          {email && sent ? (
            <div className="bg-muted/50 flex items-center gap-3 rounded-md p-3">
              <div className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full">
                <CheckIcon className="size-3" />
              </div>
              <span className="text-sm">New link sent. Check your email.</span>
            </div>
          ) : email ? (
            <Button
              type="button"
              className="w-full"
              disabled={isPending}
              onClick={() => execute({ email })}
            >
              {isPending && <SpinnerIcon className="size-4 animate-spin" />}
              Email me a new link
            </Button>
          ) : null}
          <div className="text-center">
            <TextLink
              href="/login"
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              Already set a password? Log in
            </TextLink>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
