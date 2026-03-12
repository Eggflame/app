import { BreadcrumbProvider } from "@/components/admin/navigation/breadcrumb-context";
import { AppSidebar } from "@/components/admin/navigation/sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

type Props = {
  children: React.ReactNode;
};

function Layout(props: Props) {
  return (
    <BreadcrumbProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="sticky top-0 flex h-16 shrink-0 items-center gap-2 border-b bg-background px-4"></header>
          <div className="flex flex-1 flex-col gap-4 p-4 py-6">
            {props.children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </BreadcrumbProvider>
  );
}

export default Layout;
