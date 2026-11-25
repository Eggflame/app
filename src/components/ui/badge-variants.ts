import { cva } from "class-variance-authority";

export const badgeVariants = cva(
  "h-[22px] gap-1.5 rounded-full border border-transparent px-[9px] text-xs font-semibold transition-all has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&>svg]:size-3! inline-flex items-center justify-center w-fit whitespace-nowrap shrink-0 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive overflow-hidden group/badge",
  {
    variants: {
      variant: {
        filled: "bg-primary text-primary-foreground [a]:hover:bg-primary-hover",
        secondary:
          "border-border bg-secondary text-muted-foreground [a]:hover:bg-secondary/80 [a]:hover:text-secondary-foreground",

        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary-text underline-offset-4 hover:underline",
        destructive:
          "border-destructive text-destructive [a]:hover:bg-destructive [a]:hover:text-destructive-foreground",
        neutral: "bg-accent text-foreground",
        danger: "bg-destructive-tint text-destructive",
        success: "bg-success-tint text-success",
        warning: "bg-warning-tint text-warning",
      },
    },
    defaultVariants: {
      variant: "outline",
    },
  },
);
