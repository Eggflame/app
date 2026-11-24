import { MobileSidebarTrigger } from "@/components/shared/admin/navigation/mobile-sidebar-trigger";
import Brand from "@/components/shared/navigation/brand";
import { BreadcrumbProvider } from "@/components/shared/navigation/breadcrumb-context";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { NavUserProvider } from "@/components/shared/navigation/nav-user-provider";
import { PageTransition } from "@/components/shared/page-transition";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { BrandBreadcrumb } from "@/features/brand-app/components/brand-breadcrumb";
import { BrandDefaultTheme } from "@/features/brand-app/components/brand-default-theme";
import { BrandSidebar } from "@/features/brand-app/components/brand-sidebar";
import {
  getBrandActiveCampaignNav,
  getBrandUnpaidInvoiceCount,
} from "@/features/brand-app/db";
import { requireBrand } from "@/lib/auth-helpers";

type Props = {
  children: React.ReactNode;
};

const DEFAULT_DARK_SCRIPT =
  "try{if(!localStorage.getItem('theme')){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}}catch(e){}";

async function BrandLayout({ children }: Props) {
  const { user, brand } = await requireBrand();
  const [activeCampaigns, unpaidInvoiceCount] = await Promise.all([
    getBrandActiveCampaignNav(brand.organizationId),
    getBrandUnpaidInvoiceCount(brand.organizationId),
  ]);

  const campaignNames = Object.fromEntries(
    activeCampaigns.map((c) => [c.id, c.name]),
  );

  return (
    <NavUserProvider user={user}>
      <script dangerouslySetInnerHTML={{ __html: DEFAULT_DARK_SCRIPT }} />
      <BrandDefaultTheme />
      <BreadcrumbProvider>
        <SidebarProvider>
          <BrandSidebar
            activeCampaigns={activeCampaigns}
            unpaidInvoiceCount={unpaidInvoiceCount}
          />
          <SidebarInset className="min-w-0">
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border bg-sidebar px-4">
              <MobileSidebarTrigger />
              <div className="md:hidden absolute left-1/2 -translate-x-1/2">
                <Brand />
              </div>
              <div className="hidden md:block">
                <BrandBreadcrumb campaignNames={campaignNames} />
              </div>
              <div className="ml-auto flex items-center gap-2">
                <ModeToggle />
              </div>
            </header>
            <div className="px-4 py-8 md:px-10 md:py-9 max-w-[1080px] mx-auto w-full min-w-0">
              <PageTransition>{children}</PageTransition>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </BreadcrumbProvider>
    </NavUserProvider>
  );
}

export default BrandLayout;
