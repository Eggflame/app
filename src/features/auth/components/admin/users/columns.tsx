"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { MoreVertical } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  adminBanUserAction,
  adminDeleteUserAction,
} from "@/features/auth/actions/admin/users";
import { authClient } from "@/lib/auth/client";

export const schema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  role: z.string().nullable().optional(),
  banned: z.boolean().nullable().optional(),
  emailVerified: z.boolean(),
  createdAt: z.date().or(z.string()),
});

export type User = z.infer<typeof schema>;

export const columns: ColumnDef<User>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <div className="flex items-center justify-center">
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
      <div className="flex items-center justify-center">
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select row"
        />
      </div>
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "name",
    header: "User",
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
  },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) => (
      <Badge variant="outline" className="capitalize px-1.5">
        {row.original.role || "user"}
      </Badge>
    ),
  },
  {
    accessorKey: "banned",
    header: "Status",
    cell: ({ row }) => {
      if (row.original.banned) {
        return <Badge variant="destructive">Banned</Badge>;
      }
      return (
        <Badge variant="outline" className="text-green-600 border-green-200">
          Active
        </Badge>
      );
    },
  },
  {
    accessorKey: "emailVerified",
    header: "Verified",
    cell: ({ row }) => (
      <Badge variant="outline" className="px-1.5">
        {row.original.emailVerified ? "Yes" : "No"}
      </Badge>
    ),
  },
  {
    accessorKey: "createdAt",
    header: () => <div className="text-right">Created At</div>,
    cell: ({ row }) => {
      const date = new Date(row.original.createdAt);
      return (
        <div className="text-right font-medium">{format(date, "PPP")}</div>
      );
    },
  },
  {
    id: "actions",
    cell: ({ row }) => <CellAction row={row} />,
  },
];

function CellAction({ row }: { row: { original: User } }) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { execute: banUser, isPending: isBanning } = useAction(
    adminBanUserAction,
    {
      onSuccess: () => {
        toast.success("User banned");
        router.refresh();
      },
      onError: ({ error }) =>
        toast.error(error.serverError || "Failed to ban user"),
    },
  );

  const { execute: deleteUser, isPending: isDeleting } = useAction(
    adminDeleteUserAction,
    {
      onSuccess: () => {
        toast.success("User deleted");
        router.refresh();
      },
      onError: ({ error }) =>
        toast.error(error.serverError || "Failed to delete user"),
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

  const disabled = isBanning || isDeleting;

  return (
    <>
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user?</AlertDialogTitle>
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
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="data-[state=open]:bg-muted text-muted-foreground flex size-8"
            size="icon"
          >
            <MoreVertical className="h-4 w-4" />
            <span className="sr-only">Open menu</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem
            onClick={() => router.push(`/admin/users/${row.original.id}`)}
          >
            View
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleImpersonate} disabled={disabled}>
            Impersonate
          </DropdownMenuItem>
          {!row.original.banned && (
            <DropdownMenuItem
              onClick={() => banUser({ userId: row.original.id })}
              disabled={disabled}
            >
              Ban
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDeleteOpen(true)}
            disabled={disabled}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
