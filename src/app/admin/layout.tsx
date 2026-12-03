import { cookies } from "next/headers";
import { AdminBrand } from "@/components/shared/admin/navigation/admin-brand";
import { MobileSidebarTrigger } from "@/components/shared/admin/navigation/mobile-sidebar-trigger";
import { AppSidebar } from "@/components/shared/admin/navigation/sidebar";
import { AdminBreadcrumb } from "@/components/shared/navigation/admin-breadcrumb";
import { BreadcrumbProvider } from "@/components/shared/navigation/breadcrumb-context";
import { NavUserProvider } from "@/components/shared/navigation/nav-user-provider";
import { PageTransition } from "@/components/shared/page-transition";
import { TimezoneSync } from "@/components/shared/timezone-sync";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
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
          <AppSidebar notifications={<NotificationBell userId={user.id} />} />
          <SidebarInset>
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border bg-sidebar px-4 md:hidden">
              <MobileSidebarTrigger />
              <div className="absolute left-1/2 -translate-x-1/2">
                <AdminBrand />
              </div>
            </header>
            <div className="p-6 max-w-[1400px] mx-auto w-full">
              <div className="mb-4 flex items-center gap-2">
                <SidebarTrigger className="-ml-1 hidden md:inline-flex" />
                <AdminBreadcrumb />
              </div>
              <PageTransition>{props.children}</PageTransition>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </BreadcrumbProvider>
    </NavUserProvider>
  );
}

export default Layout;
