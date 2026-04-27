"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { formatDate } from "@/lib/format";
import { AlertTriangle, Building2, Text, Trash2, UserRound } from "lucide-react";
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
import { adminDeleteUserAction } from "@/features/auth/actions";
import { authClient } from "@/lib/auth-client";

export const schema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  role: z.string().nullable().optional(),
  banned: z.boolean().nullable().optional(),
  emailVerified: z.boolean(),
  createdAt: z.date().or(z.string()),
  organization: z.string().nullable().optional(),
});

export type User = z.infer<typeof schema>;

export const columns: ColumnDef<User>[] = [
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
      <DataTableColumnHeader column={column} label="User" />
    ),
    cell: ({ row }) => {
      return (
        <div>
          <div className="font-medium">{row.original.name || "—"}</div>
          <div className="text-muted-foreground text-xs">
            {row.original.email}
          </div>
        </div>
      );
    },
    meta: {
      label: "User",
      placeholder: "Search users...",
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
      <Badge variant={"outline"} className="capitalize px-1.5">
        {row.original.role || "user"}
      </Badge>
    ),
    meta: {
      label: "Role",
      variant: "select",
      options: [
        { label: "User", value: "user" },
        { label: "Admin", value: "admin" },
      ],
    },
    enableColumnFilter: true,
  },
  {
    id: "organization",
    accessorKey: "organization",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Organization" />
    ),
    cell: ({ row }) => (
      <Badge variant={"outline"} className="capitalize px-1.5">
        {row.original.organization || "—"}
      </Badge>
    ),
    meta: {
      label: "Organization",
      variant: "select",
      icon: Building2,
    },
    enableColumnFilter: true,
  },
  {
    id: "emailVerified",
    accessorKey: "emailVerified",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Verified" />
    ),
    cell: ({ row }) => (
      <Badge
        variant={row.original.emailVerified ? "success" : "info"}
        className="capitalize px-1.5"
      >
        {row.original.emailVerified ? "Yes" : "No"}
      </Badge>
    ),
    meta: {
      label: "Verified",
    },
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
    id: "actions",
    cell: ({ row }) => <CellAction row={row} />,
    enableSorting: false,
    enableHiding: false,
  },
];

function CellAction({ row }: { row: { original: User } }) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { execute: deleteUser, isPending: isDeleting } = useAction(
    adminDeleteUserAction,
    {
      onSuccess: () => {
        toast.success("User deleted");
        router.refresh();
      },
      onError: ({ error }) => toast.error(error.serverError ?? "Failed to delete user"),
    },
  );

  const handleImpersonate = async () => {
    const res = await authClient.admin.impersonateUser({
      userId: row.original.id,
    });
    if (res.error) {
      toast.error(res.error.message || "Failed to impersonate");
    } else {
      toast.success("Impersonating user");
      router.push("/");
    }
  };

  const disabled = isDeleting;

  return (
    <div className="flex gap-2 justify-end">
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete this user?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{" "}
              <strong>{row.original.name || row.original.email}</strong> and all
              their data. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleteUser({ userId: row.original.id })}
            >
              Delete user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={handleImpersonate}
              disabled={disabled}
            >
              <UserRound />
              <span className="sr-only">Impersonate</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Impersonate</TooltipContent>
        </Tooltip>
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
