import type { PropsWithChildren } from "react";
import Brand from "@/components/shared/navigation/brand";

export default function PublicLayout({ children }: PropsWithChildren) {
  return (
    <div className="flex min-h-svh w-full flex-col items-center justify-center bg-background p-6">
      <div className="mb-8">
        <Brand className="w-32 h-auto" />
      </div>
      <main className="w-full max-w-md">{children}</main>
    </div>
  );
}
