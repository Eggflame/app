import { type NextRequest, NextResponse } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE_NAME } from "@/config/app";
import {
  AUTH_SECURE_SESSION_COOKIE_NAME,
  AUTH_SESSION_COOKIE_NAME,
} from "@/config/auth";

/**
 * Lightweight auth cookie check. UX optimization only, NOT a security boundary.
 * Real auth validation happens in requireAuth() server components.
 */

export function proxy(request: NextRequest) {
  const hasSession =
    request.cookies.has(AUTH_SESSION_COOKIE_NAME) ||
    request.cookies.has(AUTH_SECURE_SESSION_COOKIE_NAME);

  if (!hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const response = NextResponse.next();

  if (!request.cookies.has(LOCALE_COOKIE_NAME)) {
    const acceptLanguage = request.headers.get("Accept-Language");
    const locale =
      acceptLanguage?.split(",")[0]?.split(";")[0]?.trim() || DEFAULT_LOCALE;

    response.cookies.set(LOCALE_COOKIE_NAME, locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*"],
};
