import LogoDark from "@/components/shared/brand/logo_dark.svg";
import LogoLight from "@/components/shared/brand/logo_light.svg";
import { cn } from "@/lib/utils";

export default function Brand(props: { className?: string }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 w-32 h-auto group-data-[collapsible=icon]:hidden",
        props.className,
      )}
    >
      <div className="relative w-full">
        <LogoDark className="hidden dark:block w-full h-auto" />
        <LogoLight className="block dark:hidden w-full h-auto" />
        <span className="absolute -top-1 -right-6 rounded-sm border border-border px-1 py-px text-[9px] font-semibold uppercase leading-none tracking-wide text-muted-foreground">
          Beta
        </span>
      </div>
    </div>
  );
}
