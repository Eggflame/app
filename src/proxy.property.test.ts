import fc from "fast-check";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  AUTH_SECURE_SESSION_COOKIE_NAME,
  AUTH_SESSION_COOKIE_NAME,
} from "@/config/auth";
import { proxy } from "@/proxy";

const SESSION_NAMES = [
  AUTH_SESSION_COOKIE_NAME,
  AUTH_SECURE_SESSION_COOKIE_NAME,
];

const cookieValue = fc.stringMatching(/^[A-Za-z0-9._-]{1,40}$/);
const otherName = fc
  .stringMatching(/^[A-Za-z_][A-Za-z0-9._-]{0,30}$/)
  .filter((name) => !SESSION_NAMES.includes(name));
const otherCookies = fc.array(fc.tuple(otherName, cookieValue), {
  maxLength: 5,
});
const path = fc.stringMatching(/^(\/[a-z0-9-]{1,12}){0,3}$/);

function requestWith(path: string, cookies: [string, string][]) {
  const header = cookies.map(([name, value]) => `${name}=${value}`).join("; ");
  return new NextRequest(`https://app.example.test/admin${path}`, {
    headers: header ? { cookie: header } : {},
  });
}

function redirectsToLogin(response: Response) {
  const location = response.headers.get("location");
  return location !== null && new URL(location).pathname === "/login";
}

describe("proxy session cookie check", () => {
  it("lets a request through when it carries either session cookie name", () => {
    fc.assert(
      fc.property(
        path,
        fc.constantFrom(...SESSION_NAMES),
        cookieValue,
        otherCookies,
        fc.nat(),
        (to, name, value, others, at) => {
          const cookies = [...others];
          cookies.splice(at % (cookies.length + 1), 0, [name, value]);

          expect(redirectsToLogin(proxy(requestWith(to, cookies)))).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("sends a request with no session cookie to the login page", () => {
    fc.assert(
      fc.property(path, otherCookies, (to, others) => {
        expect(redirectsToLogin(proxy(requestWith(to, others)))).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});
