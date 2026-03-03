"use client";

import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import {
  adminDeleteApiKeyAction,
  adminToggleApiKeyAction,
} from "@/actions/admin/apikeys";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface OrgApiKey {
  id: string;
  name: string | null;
  prefix: string | null;
  enabled: boolean | null;
  createdAt: Date | string;
  expiresAt: Date | string | null;
  user: {
    name: string;
    email: string;
  };
}

interface OrgApiKeysTableProps {
  apiKeys: OrgApiKey[];
}

export function OrgApiKeysTable({ apiKeys }: OrgApiKeysTableProps) {
  const router = useRouter();

  const { execute: toggleKey, isPending: isToggling } = useAction(
    adminToggleApiKeyAction,
    {
      onSuccess: () => {
        toast.success("API key updated");
        router.refresh();
      },
      onError: ({ error }) =>
        toast.error(error.serverError || "Failed to update API key"),
    },
  );

  const { execute: deleteKey, isPending: isDeleting } = useAction(
    adminDeleteApiKeyAction,
    {
      onSuccess: () => {
        toast.success("API key deleted");
        router.refresh();
      },
      onError: ({ error }) =>
        toast.error(error.serverError || "Failed to delete API key"),
    },
  );

  const disabled = isToggling || isDeleting;

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Prefix</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="w-32 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {apiKeys.map((key) => (
            <TableRow key={key.id}>
              <TableCell className="font-medium">
                {key.name || "—"}
              </TableCell>
              <TableCell className="font-mono text-sm">
                {key.prefix || "—"}
              </TableCell>
              <TableCell>
                <div>
                  <div className="text-sm">{key.user.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {key.user.email}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                {key.enabled ? (
                  <Badge
                    variant="outline"
                    className="text-green-600 border-green-200"
                  >
                    Enabled
                  </Badge>
                ) : (
                  <Badge variant="secondary">Disabled</Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {format(new Date(key.createdAt), "MMM d, yyyy")}
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {key.expiresAt
                  ? format(new Date(key.expiresAt), "MMM d, yyyy")
                  : "Never"}
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    onClick={() =>
                      toggleKey({
                        apiKeyId: key.id,
                        enabled: !key.enabled,
                      })
                    }
                  >
                    {key.enabled ? "Disable" : "Enable"}
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={disabled}
                      >
                        Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent size="sm">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete API key?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently delete the API key{" "}
                          <strong>{key.name || key.prefix}</strong>. Any
                          applications using this key will stop working.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => deleteKey({ apiKeyId: key.id })}
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {apiKeys.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={7}
                className="text-muted-foreground h-24 text-center"
              >
                No API keys.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
