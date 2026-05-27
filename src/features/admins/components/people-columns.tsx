"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Text, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  adminCancelInvitationAction,
  adminRemoveMemberAction,
} from "@/features/admins/actions";
import { formatDate } from "@/lib/format";

const ROLE_VARIANT: Record<string, "outline" | "info"> = {
  owner: "info",
};

export type Person =
  | {
      kind: "member";
      id: string;
      userId: string;
      userRole: string | null;
      name: string | null;
      email: string;
      role: string;
      status: "active";
      date: Date | string;
    }
  | {
      kind: "invitation";
      id: string;
      name: null;
      email: string;
      role: string;
      status: "invited" | "expired" | "canceled";
      date: Date | string;
    };

function MemberActions({
  person,
  organizationId,
}: {
  person: Extract<Person, { kind: "member" }>;
  organizationId: string;
}) {
  const router = useRouter();

  const { execute: removeMember, isPending: isRemoving } = useAction(
    adminRemoveMemberAction,
    {
      onSuccess: () => {
        toast.success("Member removed");
        router.refresh();
      },
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to remove member"),
    },
  );

  const disabled = isRemoving;

  return (
    <div className="flex justify-end">
      <AlertDialog>
        <Tooltip>
          <TooltipTrigger asChild>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Remove member"
                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                disabled={disabled}
              >
                <Trash2 />
              </Button>
            </AlertDialogTrigger>
          </TooltipTrigger>
          <TooltipContent>Remove member</TooltipContent>
        </Tooltip>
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
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                removeMember({ organizationId, memberId: person.id })
              }
            >
              Remove member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function InvitationActions({
  person,
}: {
  person: Extract<Person, { kind: "invitation" }>;
}) {
  const router = useRouter();

  const { execute: cancelInvite, isPending: isCanceling } = useAction(
    adminCancelInvitationAction,
    {
      onSuccess: () => {
        toast.success("Invitation canceled");
        router.refresh();
      },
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

export function createPeopleColumns(
  organizationId: string,
): ColumnDef<Person>[] {
  return [
    {
      id: "person",
      accessorFn: (row) => row.name || row.email,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Member" />
      ),
      cell: ({ row }) => {
        const p = row.original;
        const initials = (p.name || p.email).slice(0, 2).toUpperCase();
        const isInvitation = p.kind === "invitation";

        return (
          <div className="flex items-center gap-3">
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-medium ${
                isInvitation
                  ? "bg-muted/50 text-muted-foreground border border-dashed"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div
                className={`truncate text-sm ${
                  isInvitation ? "text-muted-foreground" : "font-medium"
                }`}
              >
                {p.name || p.email}
              </div>
              {p.name && (
                <div className="text-muted-foreground text-xs truncate">
                  {p.email}
                </div>
              )}
            </div>
          </div>
        );
      },
      meta: {
        label: "Member",
        placeholder: "Search people...",
        variant: "text",
        icon: Text,
      },
      enableColumnFilter: true,
    },
    {
      id: "role",
      accessorKey: "role",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Role" />
      ),
      cell: ({ row }) => (
        <Badge
          variant={ROLE_VARIANT[row.original.role] ?? "outline"}
          className="capitalize"
        >
          {row.original.role}
        </Badge>
      ),
    },
    {
      id: "date",
      accessorKey: "date",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Joined" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {formatDate(row.original.date)}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => null,
      cell: ({ row }) =>
        row.original.kind === "member" ? (
          <MemberActions
            person={row.original}
            organizationId={organizationId}
          />
        ) : (
          <InvitationActions person={row.original} />
        ),
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
