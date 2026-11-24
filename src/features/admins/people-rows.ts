import type { Invitation } from "./components/invitations-columns";
import type { Member } from "./components/members-columns";
import type { Person } from "./components/people-columns";

function invitationStatusToPersonStatus(
  status: string,
): "invited" | "expired" | "canceled" | null {
  if (status === "pending") return "invited";
  if (status === "expired") return "expired";
  if (status === "canceled") return "canceled";
  return null;
}

export function toPeopleRows(
  members: Member[],
  invitations: Invitation[],
): Person[] {
  const memberRows: Person[] = members.map((m) => ({
    kind: "member",
    id: m.id,
    userId: m.user.id,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    status: m.user.accounts.length === 0 ? "invited" : "active",
    date: m.createdAt,
  }));

  const invitationRows = invitations.flatMap((inv): Person[] => {
    const status = invitationStatusToPersonStatus(inv.status);
    if (!status) return [];
    return [
      {
        kind: "invitation",
        id: inv.id,
        name: null,
        email: inv.email,
        role: inv.role || "member",
        status,
        date: inv.createdAt,
      },
    ];
  });

  return [...memberRows, ...invitationRows];
}
