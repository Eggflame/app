import { getInitials } from "@/lib/utils";

export interface TeamMemberSource {
  id: string;
  createdAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
    accounts: { id: string }[];
  };
}

export interface TeamMemberRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  initials: string;
  isCurrentUser: boolean;
  isPending: boolean;
  invitedAt: Date;
}

export function toTeamMemberRows(
  members: TeamMemberSource[],
  currentUserId: string,
): TeamMemberRow[] {
  return members.map((member) => {
    const isPending = member.user.accounts.length === 0;
    const displayName = member.user.name.trim();
    const initialsSource = displayName || member.user.email.split("@")[0] || "";
    return {
      id: member.id,
      userId: member.user.id,
      name: displayName,
      email: member.user.email,
      initials: getInitials(initialsSource),
      isCurrentUser: member.user.id === currentUserId,
      isPending,
      invitedAt: member.createdAt,
    };
  });
}
