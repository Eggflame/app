// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import { AccountSettingsView } from "@/features/account/components/account-settings-view";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "Account · Settings" };

async function AccountPage() {
  const { user } = await requireAdmin();

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title="Account"
        description="Your name, password and appearance."
      />
      <AccountSettingsView userName={user.name} />
    </div>
  );
}

export default AccountPage;
