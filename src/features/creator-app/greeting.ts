export function greetingFor(name: string) {
  const firstName = name.trim().split(/\s+/)[0];
  if (!firstName || name.includes("@")) return "Welcome";
  return `Welcome back, ${firstName}`;
}
