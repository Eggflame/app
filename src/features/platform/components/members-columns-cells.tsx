"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { DeleteIcon, EditIcon, EmailIcon, MoreIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { resendInvitationAction } from "@/features/auth/actions/resend-invitation";
import { DeleteUserDialog } from "@/features/auth/components/admin/delete-user-dialog";
import type { PlatformMember } from "@/features/platform/db";
import { whenSucceeded } from "@/lib/when-succeeded";

export function MemberActionsCell({
  member,
  onEdit,
}: {
  member: PlatformMember;
  onEdit: () => void;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { executeAsync: resend, isPending: isResending } = useAction(
    resendInvitationAction,
    {
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to resend invitation"),
    },
  );

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${member.name || member.email}`}
            className="text-muted-foreground"
            disabled={isResending}
          >
            <MoreIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <EditIcon />
            Edit user
          </DropdownMenuItem>
          {!member.emailVerified && (
            <DropdownMenuItem
              onSelect={() =>
                whenSucceeded(resend({ email: member.email }), () =>
                  toast.success(`Invitation resent to ${member.email}`),
                )
              }
            >
              <EmailIcon />
              Resend invite
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={(e) => {
              e.preventDefault();
              setDeleteOpen(true);
            }}
          >
            <DeleteIcon />
            Delete user
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DeleteUserDialog
        user={{
          id: member.userId,
          name: member.name,
          email: member.email,
        }}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
      />
    </div>
  );
}
