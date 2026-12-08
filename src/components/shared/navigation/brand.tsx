import LogoBetaDark from "@/components/shared/brand/logo_beta_dark.svg";
import LogoBetaLight from "@/components/shared/brand/logo_beta_light.svg";
import { cn } from "@/lib/utils";

export default function Brand(props: { className?: string }) {
  return (
    <div
      className={cn(
        "block w-32 h-auto group-data-[collapsible=icon]:hidden",
        props.className,
      )}
    >
      <LogoBetaDark className="hidden dark:block w-full h-auto" />
      <LogoBetaLight className="block dark:hidden w-full h-auto" />
    </div>
  );
}
