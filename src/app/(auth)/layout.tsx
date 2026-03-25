import type { PropsWithChildren } from "react";
import { AuthNavbar } from "@/components/shared/navigation/auth-navbar";

function Layout({ children }: PropsWithChildren) {
  return (
    <div className="flex flex-col min-h-svh w-full">
      <AuthNavbar />
      <div className="flex grow items-center justify-center p-6 md:p-10">
        {children}
      </div>
    </div>
  );
}

export default Layout;
