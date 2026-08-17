"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  adminCancelInvitationAction,
  adminRemoveMemberAction,
} from "@/features/admins/actions";
import type { Person } from "@/features/admins/components/people-columns";

export function MemberActions({
  person,
  organizationId,
  onEdit,
}: {
  person: Extract<Person, { kind: "member" }>;
  organizationId: string;
  onEdit: () => void;
}) {
  const [removeOpen, setRemoveOpen] = useState(false);

  const { execute: removeMember, isPending: isRemoving } = useAction(
    adminRemoveMemberAction,
    {
      onSuccess: () => {
        toast.success("Member removed");
        setRemoveOpen(false);
      },
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to remove member"),
    },
  );

  const disabled = isRemoving;

  return (
    <div className="flex justify-end">
      <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <Trash2 />
            </AlertDialogMedia>
            <AlertDialogTitle>Remove member?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{person.name || person.email}</strong> will be removed
              from this organization. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disabled}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={disabled}
              onClick={() =>
                removeMember({ organizationId, memberId: person.id })
              }
            >
              Remove member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Member actions"
              className="text-muted-foreground"
              disabled={disabled}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil />
              Edit user
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={(e) => {
                e.preventDefault();
                setRemoveOpen(true);
              }}
            >
              <Trash2 />
              Remove from organization
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </AlertDialog>
    </div>
  );
}

export function InvitationActions({
  person,
}: {
  person: Extract<Person, { kind: "invitation" }>;
}) {
  const { execute: cancelInvite, isPending: isCanceling } = useAction(
    adminCancelInvitationAction,
    {
      onSuccess: () => toast.success("Invitation canceled"),
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to cancel invitation"),
    },
  );

  const disabled = isCanceling;
  const canCancel = person.status === "invited";

  return (
    <div className="flex justify-end">
      {canCancel && (
        <AlertDialog>
          <Tooltip>
            <TooltipTrigger asChild>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Cancel invitation"
                  className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                  disabled={disabled}
                >
                  <Trash2 />
                </Button>
              </AlertDialogTrigger>
            </TooltipTrigger>
            <TooltipContent>Cancel invitation</TooltipContent>
          </Tooltip>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia className="bg-destructive/10 text-destructive">
                <Trash2 />
              </AlertDialogMedia>
              <AlertDialogTitle>Cancel invitation?</AlertDialogTitle>
              <AlertDialogDescription>
                The invitation to <strong>{person.email}</strong> will be
                canceled.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep invitation</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => cancelInvite({ invitationId: person.id })}
              >
                Cancel invitation
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
