"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps, toast } from "sonner";
import {
  ErrorIcon,
  InfoIcon,
  SpinnerIcon,
  SuccessIcon,
  WarningIcon,
} from "@/components/icons";

const showError = toast.error;
toast.error = (message, data) =>
  showError(message, { duration: Infinity, closeButton: true, ...data });

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="top-right"
      offset={{ top: 64 }}
      mobileOffset={{ top: 64 }}
      className="toaster group"
      icons={{
        success: <SuccessIcon className="size-4 text-success" />,
        info: <InfoIcon className="size-4 text-muted-foreground" />,
        warning: <WarningIcon className="size-4 text-warning" />,
        error: <ErrorIcon className="size-4 text-destructive" />,
        loading: <SpinnerIcon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius-md)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "!bg-popover/95 !text-popover-foreground !border-border shadow-xl ring-1 ring-foreground/5 backdrop-blur-md relative overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-[3px]",
          success: "before:bg-success",
          error: "before:bg-destructive !pr-10",
          warning: "before:bg-warning",
          info: "before:bg-muted-foreground",
          title: "text-sm font-medium",
          description: "!text-muted-foreground text-xs",
          actionButton: "!bg-primary !text-primary-foreground",
          cancelButton: "!bg-muted !text-muted-foreground",
          closeButton:
            "!left-auto !right-2 !top-1/2 !size-6 !-translate-y-1/2 ![transform:none] !border-0 !bg-transparent !text-muted-foreground hover:!text-foreground focus-visible:!ring-2 focus-visible:!ring-ring",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
