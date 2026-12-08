/**
 * Session helpers for the seeded admin.
 *
 * Login happens over plain HTTP against the booted app's Better Auth endpoint;
 * nothing from `@/lib/auth` is imported into the Playwright process. The app
 * runs as a production build, so `useSecureCookies` is on and the session
 * cookie arrives as `__Secure-egflm.session_token`. Chromium treats 127.0.0.1
 * as a trustworthy origin, so Secure cookies still flow over http.
 *
 * The browser's timezone cookie is seeded alongside the session. Without it
 * the admin layout's TimezoneSync writes the cookie on first paint and calls
 * `router.refresh()`, and on a slow runner that refresh lands mid-test and
 * remounts whatever the spec is interacting with.
 */

import type { BrowserContext } from "@playwright/test";
import { TIMEZONE_COOKIE_NAME } from "@/config/app";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  BASE_URL,
  WORKER_HEADERS,
} from "../setup/sandbox";

const BROWSER_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

export interface SessionCookie {
  name: string;
  value: string;
}

export const parseSetCookie = (header: string): SessionCookie => {
  const pair = header.split(";")[0];
  const separator = pair.indexOf("=");
  return {
    name: pair.slice(0, separator).trim(),
    value: pair.slice(separator + 1).trim(),
  };
};

/** Signs in via `POST /api/auth/sign-in/email` and returns the session cookies. */
export async function signInWithEmail(
  email: string,
  password: string,
): Promise<SessionCookie[]> {
  const response = await fetch(`${BASE_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE_URL,
      ...WORKER_HEADERS,
    },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new Error(
      `Sign-in for ${email} failed with ${response.status}: ${await response.text()}`,
    );
  }

  const cookies = response.headers
    .getSetCookie()
    .map(parseSetCookie)
    .filter((cookie) => cookie.value.length > 0);

  if (!cookies.some((cookie) => cookie.name.includes("session_token"))) {
    throw new Error(`Sign-in for ${email} returned no session cookie`);
  }

  return cookies;
}

/** Signs in as the seeded admin and returns the session cookies. */
export async function signInAsAdmin(): Promise<SessionCookie[]> {
  return signInWithEmail(ADMIN_EMAIL, ADMIN_PASSWORD);
}

let workerAdminSession: Promise<SessionCookie[]> | undefined;

/** Signs in once per worker process, so `request` specs stay inside the sign-in rate limit. */
export function adminSession(): Promise<SessionCookie[]> {
  workerAdminSession ??= signInAsAdmin();
  return workerAdminSession;
}

/** Applies session cookies to a browser context, for page-level specs. */
export async function applySessionCookies(
  context: BrowserContext,
  cookies: SessionCookie[],
): Promise<void> {
  await context.addCookies([
    ...cookies.map(({ name, value }) => ({
      name,
      value,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      secure: name.startsWith("__Secure-"),
      sameSite: "Lax" as const,
    })),
    {
      name: TIMEZONE_COOKIE_NAME,
      value: BROWSER_TIMEZONE,
      domain: "127.0.0.1",
      path: "/",
      sameSite: "Lax" as const,
    },
  ]);
}

/** Serializes session cookies into a `Cookie` header, for API-project specs. */
export function cookieHeader(cookies: SessionCookie[]): string {
  return cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}
