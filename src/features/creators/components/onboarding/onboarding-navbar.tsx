"use client";

import { Flame } from "lucide-react";
import Link from "next/link";

export function OnboardingNavbar() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 font-medium">
          <div className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-md">
            <Flame className="size-4" />
          </div>
          Eggflame
        </Link>
      </div>
    </header>
  );
}
