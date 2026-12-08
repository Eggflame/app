// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import Link from "next/link";
import Brand from "@/components/shared/navigation/brand";
import { ModeToggle } from "@/components/shared/navigation/mode-toggle";
import { PageTitle } from "@/components/shared/page-title";
import { TextLink } from "@/components/shared/text-link";
import { isAuthenticated } from "@/lib/auth-helpers";

export default async function NotFound() {
  const session = await isAuthenticated();
  const href = session ? "/" : "/login";
  const label = session ? "Go home" : "Sign in";

  return (
    <div className="flex min-h-svh flex-col">
      <header>
        <div className="mx-auto flex h-14 container items-center justify-between px-6">
          <Link href="/">
            <Brand />
          </Link>
          <ModeToggle />
        </div>
      </header>
      <div className="flex grow flex-col items-center justify-center gap-4 p-6 md:p-10">
        <PageTitle>404</PageTitle>
        <p className="text-muted-foreground">This page could not be found.</p>
        <TextLink href={href} className="text-sm">
          {label}
        </TextLink>
      </div>
    </div>
  );
}
