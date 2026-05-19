"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, Mail, Text } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { resendInvitationAction } from "@/features/auth/actions/resend-invitation";
import type { PlatformMember } from "@/features/platform/db";
import { formatDate } from "@/lib/format";

export const columns: ColumnDef<PlatformMember>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => <div className="font-medium">{row.original.name}</div>,
    meta: {
      label: "Name",
      placeholder: "Search members...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "email",
    accessorKey: "email",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Email" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">{row.original.email}</div>
    ),
    enableSorting: false,
    meta: { label: "Email" },
  },
  {
    id: "emailVerified",
    accessorKey: "emailVerified",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) =>
      row.original.emailVerified ? (
        <Badge variant="success">Active</Badge>
      ) : (
        <Badge variant="outline">Pending</Badge>
      ),
    enableSorting: false,
    meta: { label: "Status" },
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Joined" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {formatDate(row.original.createdAt)}
      </div>
    ),
    meta: { label: "Joined" },
  },
  {
    id: "actions",
    cell: ({ row }) => <ResendCell member={row.original} />,
    enableSorting: false,
    enableHiding: false,
  },
];

function ResendCell({ member }: { member: PlatformMember }) {
  const { execute, isPending } = useAction(resendInvitationAction, {
    onSuccess: () => toast.success(`Invitation resent to ${member.email}`),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to resend invitation"),
  });

  // Active members (email verified) have already signed in — no invite to resend.
  if (member.emailVerified) return null;

  return (
    <div className="flex justify-end">
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              onClick={() => execute({ email: member.email })}
              disabled={isPending}
            >
              {isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Mail data-icon="inline-start" />
              )}
              Resend invite
            </Button>
          </TooltipTrigger>
          <TooltipContent>Send another magic-link email</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}
