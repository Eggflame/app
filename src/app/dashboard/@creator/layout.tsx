import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { BreadcrumbProvider } from "@/features/creators/components/navigation/breadcrumb-context";
import { CreatorSidebar } from "@/features/creators/components/navigation/sidebar";

type Props = {
  children: React.ReactNode;
};

function Layout(props: Props) {
  return (
    <BreadcrumbProvider>
      <SidebarProvider>
        <CreatorSidebar />
        <SidebarInset>
          <header className="sticky top-0 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 flex-row-reverse">
            <ModeToggle />
          </header>
          <div className="p-6">{props.children}</div>
        </SidebarInset>
      </SidebarProvider>
    </BreadcrumbProvider>
  );
}

export default Layout;
