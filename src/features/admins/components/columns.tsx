"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { formatDate } from "@/lib/format";
import { AlertTriangle, Mail, Text, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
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
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { resendInvitationAction } from "@/features/auth/actions";
import { adminDeleteOrganizationAction } from "@/features/admins/actions";

// Define the schema based on the Prisma model
export const schema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  type: z.enum(["brand", "creator"]),
  createdAt: z.date().or(z.string()),
  ownerEmail: z.string().email().optional(),
  stripeStatus: z
    .object({
      isDetailsSubmitted: z.boolean(),
      canReceivePayouts: z.boolean(),
    })
    .nullable()
    .optional(),
});

export type Organization = z.infer<typeof schema>;

export const columns: ColumnDef<Organization>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <div>
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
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
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => {
      return <div className="font-medium">{row.original.name}</div>;
    },
    meta: {
      label: "Name",
      placeholder: "Search organizations...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "slug",
    accessorKey: "slug",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Slug" />
    ),
    cell: ({ row }) => {
      return <div className="text-muted-foreground">{row.original.slug}</div>;
    },
    meta: {
      label: "Slug",
    },
  },
  {
    id: "type",
    accessorKey: "type",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Type" />
    ),
    cell: ({ row }) => (
      <div className="w-32">
        <Badge variant="outline" className="capitalize px-1.5">
          {row.original.type}
        </Badge>
      </div>
    ),
    enableColumnFilter: true,
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Created At" />
    ),
    cell: ({ row }) => {
      return <div className="font-medium">{formatDate(row.original.createdAt)}</div>;
    },
    meta: {
      label: "Created At",
    },
  },
  {
    id: "stripeStatus",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Stripe Account" />
    ),
    cell: ({ row }) => {
      const status = row.original.stripeStatus;
      if (status === undefined) return null;
      if (!status) {
        return <Badge variant="secondary">Pending</Badge>;
      }
      if (status.isDetailsSubmitted && status.canReceivePayouts) {
        return <Badge variant="success">Verified</Badge>;
      }
      if (status.isDetailsSubmitted) {
        return <Badge variant="warning">Incomplete</Badge>;
      }
      return <Badge variant="secondary">Pending</Badge>;
    },
    meta: {
      label: "Stripe Account",
    },
  },
  {
    id: "actions",
    cell: ({ row }) => <CellAction row={row} />,
    enableSorting: false,
    enableHiding: false,
  },
];

function CellAction({ row }: { row: { original: Organization } }) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { execute: resendInvite, isPending: isResending } = useAction(
    resendInvitationAction,
    {
      onSuccess: () => {
        toast.success("Invitation resent successfully");
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to resend invitation");
      },
    },
  );

  const { execute: deleteOrg, isPending: isDeleting } = useAction(
    adminDeleteOrganizationAction,
    {
      onSuccess: () => {
        toast.success("Organization deleted");
        router.refresh();
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to delete organization");
      },
    },
  );

  const disabled = isResending || isDeleting;

  return (
    <div className="flex gap-2 justify-end">
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete this organization?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{row.original.name}</strong>{" "}
              and all associated data — campaigns, members, invitations, and
              channels. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleteOrg({ id: row.original.id })}
            >
              Delete organization
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TooltipProvider delayDuration={0}>
        {row.original.ownerEmail && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() =>
                  resendInvite({ email: row.original.ownerEmail as string })
                }
                disabled={disabled}
              >
                <Mail />
                <span className="sr-only">Resend Invitation</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Resend Invitation</TooltipContent>
          </Tooltip>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="destructive"
              size="icon-sm"
              onClick={() => setDeleteOpen(true)}
              disabled={disabled}
            >
              <Trash2 />
              <span className="sr-only">Delete</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Delete</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}
