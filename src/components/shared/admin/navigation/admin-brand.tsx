import LogoDark from "@/components/shared/brand/logo_dark.svg";
import LogoLight from "@/components/shared/brand/logo_light.svg";
import { cn } from "@/lib/utils";

export function AdminBrand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <LogoLight className="block dark:hidden w-28 h-auto" />
      <LogoDark className="hidden dark:block w-28 h-auto" />
      <span className="rounded-sm border border-sidebar-border px-1.5 py-0.5 text-[11px] font-medium leading-none text-muted-foreground">
        Admin
      </span>
    </div>
  );
}
