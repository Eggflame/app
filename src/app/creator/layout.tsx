import { redirect } from "next/navigation";
import { MobileSidebarTrigger } from "@/components/shared/admin/navigation/mobile-sidebar-trigger";
import Brand from "@/components/shared/navigation/brand";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { NavUserProvider } from "@/components/shared/navigation/nav-user-provider";
import { PageTransition } from "@/components/shared/page-transition";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { CreatorSidebar } from "@/features/creator-app/components/creator-sidebar";
import { creatorHasChannels } from "@/features/creator-app/db";
import { requireCreator } from "@/lib/auth-helpers";

type Props = {
  children: React.ReactNode;
};

async function Layout(props: Props) {
  const { user, creator } = await requireCreator();
  if (!(await creatorHasChannels(creator.id))) redirect("/creator/onboarding");

  return (
    <NavUserProvider user={user}>
      <SidebarProvider>
        <CreatorSidebar />
        <SidebarInset>
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border bg-sidebar px-4">
            <MobileSidebarTrigger />
            <div className="md:hidden absolute left-1/2 -translate-x-1/2">
              <Brand />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <ModeToggle />
            </div>
          </header>
          <div className="px-4 py-8 md:px-10 md:py-9 max-w-[960px] mx-auto w-full min-w-0">
            <PageTransition>{props.children}</PageTransition>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </NavUserProvider>
  );
}

export default Layout;
