import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: { text: ["micro", "small"] },
    classGroups: { "text-decoration": ["text-link"] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.[0]?.toUpperCase() ?? "";
  const last = words[1]?.[0]?.toUpperCase() ?? "";
  return first + last;
}
