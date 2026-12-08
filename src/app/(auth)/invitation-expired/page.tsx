// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { InvitationExpiredCard } from "@/features/auth/components/ui/invitation-expired-card";

export default async function InvitationExpiredPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;

  return (
    <div className="w-full max-w-md">
      <InvitationExpiredCard email={email ?? null} />
    </div>
  );
}
