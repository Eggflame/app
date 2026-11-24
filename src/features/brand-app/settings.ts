import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { getInitials } from "@/lib/utils";

export interface BrandTeamMemberSource {
  id: string;
  createdAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
    accounts: { id: string }[];
  };
}

export interface BrandTeamMemberRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  initials: string;
  isCurrentUser: boolean;
  isPending: boolean;
  invitedAt: Date;
}

export function toBrandTeamRows(
  members: BrandTeamMemberSource[],
  currentUserId: string,
): BrandTeamMemberRow[] {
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

export function formatBrandPaymentTerms(days: number | null): string {
  const effective = days ?? DEFAULT_PAYMENT_TERMS_DAYS;
  if (effective === 0) return "Due on receipt";
  if (effective === 1) return "1 day after the invoice date";
  return `${effective} days after the invoice date`;
}
