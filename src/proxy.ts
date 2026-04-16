import { type NextRequest, NextResponse } from "next/server";

/**
 * Lightweight auth cookie check — UX optimization only, not a security boundary.
 * The actual auth validation happens in requireAuth() server components.
 * This just avoids full server component execution for unauthenticated requests.
 */

const AUTH_COOKIE_NAME = "egflm.session_token";
const LOCALE_COOKIE = "locale";

export function proxy(request: NextRequest) {
  const hasSession =
    request.cookies.has(AUTH_COOKIE_NAME) ||
    request.cookies.has(`__Secure-${AUTH_COOKIE_NAME}`);

  if (!hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const response = NextResponse.next();

  if (!request.cookies.has(LOCALE_COOKIE)) {
    const acceptLanguage = request.headers.get("Accept-Language");
    const locale =
      acceptLanguage?.split(",")[0]?.split(";")[0]?.trim() || "en-US";

    response.cookies.set(LOCALE_COOKIE, locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*"],
};
