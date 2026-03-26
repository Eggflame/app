"use client";
import { Maximize2, Minimize2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { EntityCreationModalProps } from "./types";

export function EntityCreationModal({
  open,
  onOpenChange,
  breadcrumb,
  submitLabel,
  isPending,
  onSubmit,
  createMore,
  onCreateMoreChange,
  children,
}: EntityCreationModalProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay
          className={cn(isFullscreen && "bg-background/80 backdrop-blur-none")}
        />
        <DialogContent
          showCloseButton={false}
          className={cn(
            "flex flex-col gap-0 p-0 overflow-hidden transition-all duration-200",
            isFullscreen
              ? "fixed inset-0 m-0 h-screen w-screen sm:max-w-none rounded-none translate-x-0 translate-y-0 top-0 left-0 border-none shadow-none"
              : "h-[min(85vh,720px)] rounded-xl border shadow-lg sm:max-w-2xl",
          )}
        >
          <DialogTitle className="sr-only">
            {breadcrumb.parent} - {breadcrumb.current}
          </DialogTitle>
          {/* Header */}
          <div className="flex h-12 shrink-0 items-center justify-between border-b px-4 bg-muted/30">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>{breadcrumb.parent}</span>
              <span>-</span>
              <span className="font-medium text-foreground">
                {breadcrumb.current}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsFullscreen(!isFullscreen)}
                className="text-muted-foreground hover:text-foreground"
              >
                {isFullscreen ? (
                  <Minimize2 className="size-4" />
                ) : (
                  <Maximize2 className="size-4" />
                )}
                <span className="sr-only">Toggle fullscreen</span>
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onOpenChange(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
                <span className="sr-only">Close</span>
              </Button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
            <div
              className={cn(
                "mx-auto",
                isFullscreen ? "max-w-4xl w-full" : "w-full",
              )}
            >
              {children}
            </div>
          </div>

          {/* Footer */}
          <div className="flex h-14 shrink-0 items-center justify-between border-t px-4 bg-muted/10">
            <div className="flex items-center gap-2">
              {onCreateMoreChange && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Switch
                    id="create-more"
                    size="sm"
                    checked={createMore}
                    onCheckedChange={onCreateMoreChange}
                  />
                  <label
                    htmlFor="create-more"
                    className="cursor-pointer select-none"
                  >
                    Create more
                  </label>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={onSubmit}
                disabled={isPending}
                className="min-w-20"
              >
                {isPending ? "Pending..." : submitLabel}
              </Button>
            </div>
          </div>
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
