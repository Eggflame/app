import type { PropsWithChildren } from "react";
import { AuthNavbar } from "@/components/navigation/AuthNavbar";

function Layout({ children }: PropsWithChildren) {
  return (
    <div className="w-full">
      <AuthNavbar />
      {children}
    </div>
  );
}

export default Layout;
