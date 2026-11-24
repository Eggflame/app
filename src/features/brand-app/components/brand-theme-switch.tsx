"use client";

import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

export function BrandThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <div className="flex items-center justify-between gap-3 px-2 py-1.5 text-sm">
      <span id="brand-theme-label">Theme</span>
      <fieldset
        aria-labelledby="brand-theme-label"
        className="inline-flex rounded-[7px] bg-foreground/[0.07] p-0.5"
      >
        {THEMES.map((theme) => {
          const on = resolvedTheme === theme.value;
          return (
            <button
              key={theme.value}
              type="button"
              aria-pressed={on}
              onClick={() => setTheme(theme.value)}
              className={cn(
                "h-[22px] rounded-[5px] px-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground",
                on &&
                  "bg-card text-foreground shadow-[0_1px_2px_oklch(0_0_0/0.14)]",
              )}
            >
              {theme.label}
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
