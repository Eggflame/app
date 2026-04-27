import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { UserSessionsTable } from "./user-sessions-table";

interface Session {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date | string;
  expiresAt: Date | string;
}

export function UserSessionsSection({ sessions }: { sessions: Session[] }) {
  return (
    <SectionShell
      title="Active sessions"
      description="Devices currently signed in as this user. Revoke to sign them out."
    >
      <UserSessionsTable sessions={sessions} />
    </SectionShell>
  );
}
