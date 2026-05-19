import { CommandSearch } from "@/components/shared/admin/navigation/command-search";
import { AppSidebar } from "@/components/shared/admin/navigation/sidebar";
import { EntityModalProvider } from "@/components/shared/entity-modal";
import { AdminBreadcrumb } from "@/components/shared/navigation/admin-breadcrumb";
import { BreadcrumbProvider } from "@/components/shared/navigation/breadcrumb-context";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { NavUserProvider } from "@/components/shared/navigation/nav-user-provider";
import { PageTransition } from "@/components/shared/page-transition";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { getAllBrands } from "@/features/brands/db";
import { getCampaigns } from "@/features/campaigns/db";
import {
  getAllCreators,
  getCreatorsWithStripeAccounts,
} from "@/features/creators/db";
import {
  invoiceableCampaigns,
  verifiedCreatorsOnly,
} from "@/features/eligibility/eligibility";
import { AdminNotificationBellLoader } from "@/features/notifications/components/admin-notification-bell-loader";
import { requireAdmin } from "@/lib/auth-helpers";

type Props = {
  children: React.ReactNode;
};

async function Layout(props: Props) {
  const [{ user }, brands, creators, campaigns, creatorsWithStripe] =
    await Promise.all([
      requireAdmin(),
      getAllBrands(),
      getAllCreators(),
      getCampaigns(),
      getCreatorsWithStripeAccounts(),
    ]);

  const verifiedCreators = verifiedCreatorsOnly(creatorsWithStripe).map(
    ({ id, name }) => ({ id, name }),
  );

  return (
    <NavUserProvider user={user}>
      <BreadcrumbProvider>
        <EntityModalProvider
          entityOptions={{
            brands,
            creators,
            verifiedCreators,
            campaigns: invoiceableCampaigns(campaigns),
          }}
        >
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset>
              <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 backdrop-blur-sm px-4">
                <SidebarTrigger className="-ml-1" />
                <AdminBreadcrumb />
                <div className="ml-auto flex items-center gap-2">
                  <CommandSearch />
                  <AdminNotificationBellLoader userId={user.id} />
                  <ModeToggle />
                </div>
              </header>
              <div className="p-6 max-w-[1400px] mx-auto w-full">
                <PageTransition>{props.children}</PageTransition>
              </div>
            </SidebarInset>
          </SidebarProvider>
        </EntityModalProvider>
      </BreadcrumbProvider>
    </NavUserProvider>
  );
}

export default Layout;
