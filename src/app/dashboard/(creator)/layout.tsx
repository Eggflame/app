import { redirect } from "next/navigation";
import { BreadcrumbProvider } from "@/components/shared/navigation/breadcrumb-context";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { NavUserProvider } from "@/components/shared/navigation/nav-user-provider";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { StripeVerificationBanner } from "@/features/creators/components/dashboard/stripe-verification-banner";
import { CreatorSidebar } from "@/features/creators/components/navigation/sidebar";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { getActiveOrganization, isAuthenticated } from "@/lib/auth-helpers";

type Props = {
  children: React.ReactNode;
};

async function Layout(props: Props) {
  const session = await isAuthenticated();
  if (!session?.user) redirect("/login");

  const organization = await getActiveOrganization();
  const stripeAccountId = organization?.stripeAccountId;

  let isStripeVerified = true;
  if (stripeAccountId) {
    const status = await getStripeAccountStatus(stripeAccountId);
    isStripeVerified = status.isDetailsSubmitted;
  }

  return (
    <NavUserProvider user={session.user}>
      <BreadcrumbProvider>
        <SidebarProvider>
          <CreatorSidebar />
          <SidebarInset>
            <header className="sticky top-0 flex h-14 shrink-0 items-center gap-2 border-b bg-sidebar px-4 flex-row-reverse">
              <ModeToggle />
            </header>
            <div className="space-y-6 p-6">
              {!isStripeVerified && <StripeVerificationBanner />}
              {props.children}
            </div>
          </SidebarInset>
        </SidebarProvider>
      </BreadcrumbProvider>
    </NavUserProvider>
  );
}

export default Layout;
