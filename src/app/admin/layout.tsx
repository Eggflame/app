import { AppSidebar } from "@/components/shared/admin/navigation/sidebar";
import { EntityModalProvider } from "@/components/shared/entity-modal";
import { BreadcrumbProvider } from "@/components/shared/navigation/breadcrumb-context";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { getAllOrganizationsByType } from "@/features/organizations/db";

type Props = {
  children: React.ReactNode;
};

async function Layout(props: Props) {
  const [brands, creators] = await Promise.all([
    getAllOrganizationsByType("brand"),
    getAllOrganizationsByType("creator"),
  ]);

  return (
    <BreadcrumbProvider>
      <EntityModalProvider entityOptions={{ brands, creators }}>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset>
            <header className="sticky top-0 flex h-14 shrink-0 items-center gap-2 border-b bg-sidebar px-4 flex-row-reverse">
              <ModeToggle />
            </header>
            <div className="p-6">{props.children}</div>
          </SidebarInset>
        </SidebarProvider>
      </EntityModalProvider>
    </BreadcrumbProvider>
  );
}

export default Layout;
