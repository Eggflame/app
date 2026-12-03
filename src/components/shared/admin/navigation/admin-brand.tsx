import LogoAdminDark from "@/components/shared/brand/logo_admin_dark.svg";
import LogoAdminLight from "@/components/shared/brand/logo_admin_light.svg";
import { cn } from "@/lib/utils";

export function AdminBrand({ className }: { className?: string }) {
  return (
    <span className={cn("block w-48", className)}>
      <LogoAdminLight className="block h-auto w-full dark:hidden" />
      <LogoAdminDark className="hidden h-auto w-full dark:block" />
    </span>
  );
}
