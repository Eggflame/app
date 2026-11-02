"use client";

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

export function TrackedLinkDestinationDialog({
  open,
  onOpenChange,
  onConfirm,
  currentUrl,
  nextUrl,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  currentUrl: string;
  nextUrl: string;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Change the destination?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <dl className="space-y-1.5">
                <div>
                  <dt className="font-medium text-foreground">Current</dt>
                  <dd className="font-mono text-xs break-all">{currentUrl}</dd>
                </div>
                <div>
                  <dt className="font-medium text-foreground">New</dt>
                  <dd className="font-mono text-xs break-all">{nextUrl}</dd>
                </div>
              </dl>
              <p>
                Visitors who open the short link after this change land on the
                new page. The short link address stays the same.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep current</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>
            Change destination
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
