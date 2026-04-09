import { redirect } from "next/navigation";
import { NavUserProvider } from "@/components/shared/navigation/nav-user-provider";
import { BreadcrumbProvider } from "@/components/shared/navigation/breadcrumb-context";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { CreatorSidebar } from "@/features/creators/components/navigation/sidebar";
import { isAuthenticated } from "@/lib/auth-helpers";

type Props = {
  children: React.ReactNode;
};

async function Layout(props: Props) {
  const session = await isAuthenticated();
  if (!session?.user) redirect("/login");

  return (
    <NavUserProvider user={session.user}>
      <BreadcrumbProvider>
        <SidebarProvider>
          <CreatorSidebar />
          <SidebarInset>
            <header className="sticky top-0 flex h-14 shrink-0 items-center gap-2 border-b bg-sidebar px-4 flex-row-reverse">
              <ModeToggle />
            </header>
            <div className="p-6">{props.children}</div>
          </SidebarInset>
        </SidebarProvider>
      </BreadcrumbProvider>
    </NavUserProvider>
  );
}

export default Layout;
