"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { Mail, Text, Trash2 } from "lucide-react";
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
import { resendInvitationAction } from "@/features/auth/actions";
import { adminRemoveMemberAction } from "@/features/organizations/actions";

const ROLE_VARIANT: Record<string, "outline" | "info"> = {
  owner: "info",
};

export interface Member {
  id: string;
  role: string;
  createdAt: Date | string;
  user: {
    id: string;
    name: string | null;
    email: string;
  };
}

function CellActions({
  member,
  organizationId,
}: {
  member: Member;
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
    <div className="flex items-center justify-end gap-1">
      <AlertDialog>
        <Tooltip>
          <TooltipTrigger asChild>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                disabled={disabled}
              >
                <Mail className="h-3.5 w-3.5" />
                <span className="sr-only">Resend invitation</span>
              </Button>
            </AlertDialogTrigger>
          </TooltipTrigger>
          <TooltipContent>Resend invitation</TooltipContent>
        </Tooltip>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Resend invitation?</AlertDialogTitle>
            <AlertDialogDescription>
              A new sign-in link will be sent to{" "}
              <strong>{member.user.email}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => resendInvite({ email: member.user.email })}
            >
              Send
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog>
        <Tooltip>
          <TooltipTrigger asChild>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="text-destructive hover:text-destructive h-7 w-7"
                disabled={disabled}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="sr-only">Remove member</span>
              </Button>
            </AlertDialogTrigger>
          </TooltipTrigger>
          <TooltipContent>Remove member</TooltipContent>
        </Tooltip>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove member?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{member.user.name || member.user.email}</strong> will be
              removed from this organization. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                removeMember({
                  organizationId,
                  memberId: member.id,
                })
              }
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function createColumns(organizationId: string): ColumnDef<Member>[] {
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
      id: "member",
      accessorFn: (row) => row.user.name || row.user.email,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Member" />
      ),
      cell: ({ row }) => {
        const name = row.original.user.name;
        const email = row.original.user.email;
        const initials = (name || email).slice(0, 2).toUpperCase();

        return (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
              {initials}
            </div>
            <div>
              <div className="font-medium">{name || "—"}</div>
              <div className="text-muted-foreground text-xs">{email}</div>
            </div>
          </div>
        );
      },
      meta: {
        label: "Member",
        placeholder: "Search members...",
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
      id: "createdAt",
      accessorKey: "createdAt",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Joined" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {format(new Date(row.original.createdAt), "MMM d, yyyy")}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => <div className="text-right">Actions</div>,
      cell: ({ row }) => (
        <CellActions member={row.original} organizationId={organizationId} />
      ),
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
