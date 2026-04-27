"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Mail, Text, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  adminCancelInvitationAction,
  adminRemoveMemberAction,
} from "@/features/admins/actions";
import { resendInvitationAction } from "@/features/auth/actions";
import { formatDate } from "@/lib/format";

const ROLE_VARIANT: Record<string, "outline" | "info"> = {
  owner: "info",
};

export type Person =
  | {
      kind: "member";
      id: string;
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

  const { execute: resendInvite, isPending: isResending } = useAction(
    resendInvitationAction,
    {
      onSuccess: () => toast.success("Invitation resent"),
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to resend invitation"),
    },
  );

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

  const disabled = isResending || isRemoving;

  return (
    <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
      <AlertDialog>
        <Tooltip>
          <TooltipTrigger asChild>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                disabled={disabled}
              >
                <Mail className="h-3.5 w-3.5" />
                <span className="sr-only">Resend invitation</span>
              </Button>
            </AlertDialogTrigger>
          </TooltipTrigger>
          <TooltipContent>Resend invitation</TooltipContent>
        </Tooltip>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-primary/10 text-primary">
              <Mail />
            </AlertDialogMedia>
            <AlertDialogTitle>Resend invitation?</AlertDialogTitle>
            <AlertDialogDescription>
              A new sign-in link will be sent to <strong>{person.email}</strong>
              .
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => resendInvite({ email: person.email })}
            >
              Send invitation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog>
        <Tooltip>
          <TooltipTrigger asChild>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                disabled={disabled}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="sr-only">Remove member</span>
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

  const { execute: resendInvite, isPending: isResending } = useAction(
    resendInvitationAction,
    {
      onSuccess: () => toast.success("Invitation resent"),
      onError: ({ error }) =>
        toast.error(error.serverError ?? "Failed to resend invitation"),
    },
  );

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

  const disabled = isResending || isCanceling;
  const canCancel = person.status === "invited";

  return (
    <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            disabled={disabled}
            onClick={() => resendInvite({ email: person.email })}
          >
            <Mail className="h-3.5 w-3.5" />
            <span className="sr-only">Resend invitation</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Resend invitation</TooltipContent>
      </Tooltip>

      {canCancel && (
        <AlertDialog>
          <Tooltip>
            <TooltipTrigger asChild>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                  disabled={disabled}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="sr-only">Cancel invitation</span>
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
      id: "select",
      header: ({ table }) => (
        <div>
          <Checkbox
            checked={
              table.getIsAllPageRowsSelected() ||
              (table.getIsSomePageRowsSelected() && "indeterminate")
            }
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
            aria-label="Select all"
          />
        </div>
      ),
      cell: ({ row }) => (
        <div>
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label="Select row"
          />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
      size: 32,
    },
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
      id: "status",
      accessorKey: "status",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" />
      ),
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
      meta: {
        label: "Status",
        variant: "select",
        options: [
          { label: "Active", value: "active" },
          { label: "Invited", value: "invited" },
          { label: "Expired", value: "expired" },
          { label: "Canceled", value: "canceled" },
        ],
      },
      enableColumnFilter: true,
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
