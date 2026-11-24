export type OrganizationKind = "brand" | "creator" | null;

export function homePathFor(
  role: string | null | undefined,
  organizationKind?: OrganizationKind,
) {
  if (role === "admin") return "/admin";
  if (organizationKind === "brand") return "/brand";
  if (organizationKind === "creator") return "/creator";
  return "/login";
}
