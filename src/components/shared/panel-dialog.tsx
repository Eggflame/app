"use client";

import { Maximize2, Minimize2, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------
 * Context – shares fullscreen state + onOpenChange across compound children
 * ---------------------------------------------------------------------- */

interface PanelDialogContextValue {
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  onOpenChange: (open: boolean) => void;
}

const PanelDialogContext = createContext<PanelDialogContextValue | null>(null);

function usePanelDialog() {
  const ctx = useContext(PanelDialogContext);
  if (!ctx) {
    throw new Error(
      "PanelDialog compound components must be used within <PanelDialog>",
    );
  }
  return ctx;
}

/* -------------------------------------------------------------------------
 * Root
 * ---------------------------------------------------------------------- */

interface PanelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

function PanelDialog({ open, onOpenChange, children }: PanelDialogProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const toggleFullscreen = useCallback(
    () => setIsFullscreen((prev) => !prev),
    [],
  );

  const value = useMemo(
    () => ({ isFullscreen, toggleFullscreen, onOpenChange }),
    [isFullscreen, toggleFullscreen, onOpenChange],
  );

  return (
    <PanelDialogContext.Provider value={value}>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPortal>
          <DialogOverlay
            className={cn(
              isFullscreen && "bg-background/80 backdrop-blur-none",
            )}
          />
          <DialogContent
            showCloseButton={false}
            className={cn(
              "flex flex-col gap-0 p-0 overflow-hidden transition-all duration-200",
              isFullscreen
                ? "fixed inset-0 m-0 h-screen w-screen sm:max-w-none rounded-none translate-x-0 translate-y-0 top-0 left-0 border-none shadow-none"
                : "h-[min(45vh,720px)] rounded-xl border shadow-lg sm:max-w-2xl",
            )}
          >
            {children}
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </PanelDialogContext.Provider>
  );
}

/* -------------------------------------------------------------------------
 * Header
 * ---------------------------------------------------------------------- */

interface PanelDialogHeaderProps {
  title: string;
  description?: string;
  breadcrumb?: { parent: string; current: string };
  showFullscreen?: boolean;
  children?: React.ReactNode;
}

function PanelDialogHeader({
  title,
  description,
  breadcrumb,
  showFullscreen = true,
  children,
}: PanelDialogHeaderProps) {
  const { isFullscreen, toggleFullscreen, onOpenChange } = usePanelDialog();

  return (
    <>
      <DialogTitle className="sr-only">{title}</DialogTitle>
      {description && (
        <DialogDescription className="sr-only">
          {description}
        </DialogDescription>
      )}
      <div className="flex h-12 shrink-0 items-center justify-between border-b px-4 bg-muted/30">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          {breadcrumb ? (
            <>
              <span>{breadcrumb.parent}</span>
              <span>-</span>
              <span className="font-medium text-foreground">
                {breadcrumb.current}
              </span>
            </>
          ) : (
            <span className="font-medium text-foreground">{title}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {children}
          {showFullscreen && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={toggleFullscreen}
              className="text-muted-foreground hover:text-foreground"
            >
              {isFullscreen ? (
                <Minimize2 className="size-4" />
              ) : (
                <Maximize2 className="size-4" />
              )}
              <span className="sr-only">Toggle fullscreen</span>
            </Button>
          )}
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
    </>
  );
}

/* -------------------------------------------------------------------------
 * Body
 * ---------------------------------------------------------------------- */

interface PanelDialogBodyProps {
  children: React.ReactNode;
  className?: string;
}

function PanelDialogBody({ children, className }: PanelDialogBodyProps) {
  const { isFullscreen } = usePanelDialog();

  return (
    <div className={cn("flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8", className)}>
      <div
        className={cn(
          "mx-auto",
          isFullscreen ? "max-w-4xl w-full" : "w-full",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------
 * Footer
 * ---------------------------------------------------------------------- */

interface PanelDialogFooterProps {
  children: React.ReactNode;
  className?: string;
}

function PanelDialogFooter({ children, className }: PanelDialogFooterProps) {
  return (
    <div
      className={cn(
        "flex h-14 shrink-0 items-center justify-end border-t px-4 bg-muted/10",
        className,
      )}
    >
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

/* -------------------------------------------------------------------------
 * Close – convenience wrapper for cancel / dismiss buttons
 * ---------------------------------------------------------------------- */

interface PanelDialogCloseProps
  extends React.ComponentProps<typeof Button> {
  children?: React.ReactNode;
}

function PanelDialogClose({
  children = "Cancel",
  variant = "ghost",
  size = "sm",
  ...props
}: PanelDialogCloseProps) {
  const { onOpenChange } = usePanelDialog();

  return (
    <Button
      variant={variant}
      size={size}
      onClick={() => onOpenChange(false)}
      {...props}
    >
      {children}
    </Button>
  );
}

export {
  PanelDialog,
  PanelDialogHeader,
  PanelDialogBody,
  PanelDialogFooter,
  PanelDialogClose,
};
