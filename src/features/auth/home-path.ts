export function homePathFor(role: string | null | undefined) {
  return role === "admin" ? "/admin" : "/creator";
}
