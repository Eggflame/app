"use client";

import { useRouter } from "next/navigation";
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
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  adminBanUserAction,
  adminUnbanUserAction,
} from "@/features/auth/actions/admin/users";

interface BanUserCardProps {
  userId: string;
  banned: boolean | null;
  banReason: string | null;
  banExpires: Date | string | null;
}

export function BanUserCard({
  userId,
  banned,
  banReason,
  banExpires,
}: BanUserCardProps) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [expiresInDays, setExpiresInDays] = useState("");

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

  const { execute: unbanUser, isPending: isUnbanning } = useAction(
    adminUnbanUserAction,
    {
      onSuccess: () => {
        toast.success("User unbanned");
        router.refresh();
      },
      onError: ({ error }) =>
        toast.error(error.serverError || "Failed to unban user"),
    },
  );

  const disabled = isBanning || isUnbanning;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Ban Status
          {banned ? (
            <Badge variant="destructive">Banned</Badge>
          ) : (
            <Badge
              variant="outline"
              className="text-green-600 border-green-200"
            >
              Active
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          {banned
            ? `Banned${banReason ? `: ${banReason}` : ""}${banExpires ? ` · Expires: ${new Date(banExpires).toLocaleDateString()}` : ""}`
            : "User is not currently banned"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {banned ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" disabled={disabled}>
                {isUnbanning ? "Unbanning..." : "Unban User"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent size="sm">
              <AlertDialogHeader>
                <AlertDialogTitle>Unban user?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will restore the user&apos;s access to the platform.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => unbanUser({ userId })}>
                  Unban
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" disabled={disabled}>
                Ban User
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Ban user?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will prevent the user from accessing the platform.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label htmlFor="ban-reason">Reason (optional)</Label>
                  <Input
                    id="ban-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for banning"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ban-expires">
                    Expires in days (optional, leave empty for permanent)
                  </Label>
                  <Input
                    id="ban-expires"
                    type="number"
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(e.target.value)}
                    placeholder="Number of days"
                  />
                </div>
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() =>
                    banUser({
                      userId,
                      banReason: reason || undefined,
                      banExpiresIn: expiresInDays
                        ? Number(expiresInDays) * 60 * 60 * 24
                        : undefined,
                    })
                  }
                >
                  Ban
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </CardContent>
    </Card>
  );
}
