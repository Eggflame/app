import { type NextRequest, NextResponse } from "next/server";

/**
 * Lightweight auth cookie check — UX optimization only, not a security boundary.
 * The actual auth validation happens in requireAuth() server components.
 * This just avoids full server component execution for unauthenticated requests.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("egflm.session_token");

  if (!hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*"],
};
