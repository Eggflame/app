"use client";

import { Mail, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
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

export function MemberActionsCell({
  member,
  onEdit,
}: {
  member: PlatformMember;
  onEdit: () => void;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { execute: resend, isPending: isResending } = useAction(
    resendInvitationAction,
    {
      onSuccess: () => toast.success(`Invitation resent to ${member.email}`),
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
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil />
            Edit user
          </DropdownMenuItem>
          {!member.emailVerified && (
            <DropdownMenuItem onSelect={() => resend({ email: member.email })}>
              <Mail />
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
            <Trash2 />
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
