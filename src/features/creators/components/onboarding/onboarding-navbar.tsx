"use client";

import { Flame } from "lucide-react";
import Link from "next/link";

export function OnboardingNavbar() {
  return (
    <header>
      <div className="mx-auto flex h-14 container items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-medium">
          <div className="bg-primary-foreground text-primary flex size-6 items-center justify-center rounded-md">
            <Flame className="size-4" />
          </div>
          Eggflame
        </Link>
      </div>
    </header>
  );
}
