import { BreadcrumbProvider } from "@/components/admin/navigation/breadcrumb-context";
import { Header } from "@/components/admin/navigation/header";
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
          <Header />
          <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
            {props.children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </BreadcrumbProvider>
  );
}

export default Layout;
