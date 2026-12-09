// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { PropsWithChildren } from "react";
import { AuthNavbar } from "@/components/shared/navigation/auth-navbar";
import Brand from "@/components/shared/navigation/brand";

function Layout({ children }: PropsWithChildren) {
  return (
    <div className="flex min-h-svh w-full">
      <div className="hidden md:flex md:w-2/5 relative overflow-hidden bg-gradient-to-br from-primary/10 via-primary/5 to-transparent items-center justify-center">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_50%,_var(--tw-gradient-stops))] from-primary/8 via-transparent to-transparent animate-[breathe_8s_ease-in-out_infinite]" />
        <div className="relative z-10 flex flex-col items-center gap-6 px-12 text-center">
          <Brand className="w-40 h-auto" />
          <p className="text-lg text-muted-foreground max-w-xs leading-relaxed">
            We connect technical brands with content creators, seamlessly.
          </p>
        </div>
      </div>

      <div className="flex w-full md:w-3/5 flex-col">
        <AuthNavbar />
        <div className="flex grow items-center justify-center p-6 md:p-10">
          {children}
        </div>
      </div>
    </div>
  );
}

export default Layout;
