import { cookies } from "next/headers";
import { CommandSearch } from "@/components/shared/admin/navigation/command-search";
import { MobileSidebarTrigger } from "@/components/shared/admin/navigation/mobile-sidebar-trigger";
import { AppSidebar } from "@/components/shared/admin/navigation/sidebar";
import { AdminBreadcrumb } from "@/components/shared/navigation/admin-breadcrumb";
import Brand from "@/components/shared/navigation/brand";
import { BreadcrumbProvider } from "@/components/shared/navigation/breadcrumb-context";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { NavUserProvider } from "@/components/shared/navigation/nav-user-provider";
import { PageTransition } from "@/components/shared/page-transition";
import { TimezoneSync } from "@/components/shared/timezone-sync";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TIMEZONE_COOKIE_NAME } from "@/config/app";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { requireAdmin } from "@/lib/auth-helpers";

type Props = {
  children: React.ReactNode;
};

async function Layout(props: Props) {
  const { user } = await requireAdmin();
  const tzCookie = (await cookies()).get(TIMEZONE_COOKIE_NAME)?.value ?? null;

  return (
    <NavUserProvider user={user}>
      <TimezoneSync current={tzCookie} />
      <BreadcrumbProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset>
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border bg-sidebar px-4">
              <MobileSidebarTrigger />
              <div className="md:hidden absolute left-1/2 -translate-x-1/2">
                <Brand />
              </div>
              <div className="hidden md:block">
                <AdminBreadcrumb />
              </div>
              <div className="ml-auto flex items-center gap-2">
                <div className="hidden md:block">
                  <CommandSearch />
                </div>
                <NotificationBell userId={user.id} />
                <ModeToggle />
              </div>
            </header>
            <div className="p-6 max-w-[1400px] mx-auto w-full">
              <PageTransition>{props.children}</PageTransition>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </BreadcrumbProvider>
    </NavUserProvider>
  );
}

export default Layout;
