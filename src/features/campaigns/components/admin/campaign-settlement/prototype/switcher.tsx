"use client";

// PROTOTYPE (throwaway) — floating variant switcher. Dev-only.

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const VARIANTS = [
  { key: "current", name: "Current page" },
  { key: "e4", name: "E4 - Expanding cards" },
] as const;

type VariantKey = (typeof VARIANTS)[number]["key"];

export function PrototypeSwitcher({ current }: { current: VariantKey }) {
  const router = useRouter();
  const pathname = usePathname();

  const index = VARIANTS.findIndex((v) => v.key === current);
  const go = (offset: number) => {
    const next = VARIANTS[(index + offset + VARIANTS.length) % VARIANTS.length];
    router.replace(
      next.key === "current" ? pathname : `${pathname}?variant=${next.key}`,
    );
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.closest("input,textarea,select,[contenteditable='true']") ||
        (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
      )
        return;
      const idx = VARIANTS.findIndex((v) => v.key === current);
      const offset = event.key === "ArrowLeft" ? -1 : 1;
      const next = VARIANTS[(idx + offset + VARIANTS.length) % VARIANTS.length];
      router.replace(
        next.key === "current" ? pathname : `${pathname}?variant=${next.key}`,
      );
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, pathname, router]);

  if (process.env.NODE_ENV === "production") return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border bg-background/95 px-2 py-1 shadow-lg backdrop-blur">
      <button
        type="button"
        aria-label="Previous variant"
        onClick={() => go(-1)}
        className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-36 text-center text-xs font-medium tabular-nums">
        {VARIANTS[index]?.name ?? current}
      </span>
      <button
        type="button"
        aria-label="Next variant"
        onClick={() => go(1)}
        className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
