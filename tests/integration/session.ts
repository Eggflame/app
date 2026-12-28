import type { Collection, Document } from "mongodb";
import { currentActor } from "@/test/actor";
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../setup/sandbox";
import { DB_NAME, withMongo } from "./env";

/**
 * The request headers a server action sees. They carry a real Better Auth
 * session for the role of the actor in `src/test/actor.ts`, so the real
 * guards in `src/lib/safe-action.ts` decide.
 */

const cookieByRole = new Map<string, string>();

export interface Credentials {
  email: string;
  password: string;
}

let member: { credentials: Credentials; actor: unknown } | undefined;
let forwardedFor: string | undefined;

export function forgetSessions(): void {
  cookieByRole.clear();
  member = undefined;
  forwardedFor = undefined;
  adminSessionRestored = undefined;
}

/** Sends this X-Forwarded-For header, as Google's front end does, until the next test. */
export function setForwardedFor(value: string): void {
  forwardedFor = value;
}

/** Sends the session of this user instead of the actor's role, until the next `setActor` or test. */
export function signInAs(credentials: Credentials): void {
  member = { credentials, actor: currentActor() };
}

function signedInMember(): Credentials | undefined {
  return member?.actor === currentActor() ? member.credentials : undefined;
}

async function signIn(email: string, password: string): Promise<string> {
  const { auth } = await import("@/lib/auth");
  const { headers } = await auth.api.signInEmail({
    body: { email, password },
    returnHeaders: true,
  });
  const cookies = headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
  if (!cookies) throw new Error(`Sign-in for ${email} set no cookie`);
  return cookies;
}

const sessions = <T>(use: (collection: Collection) => Promise<T>) =>
  withMongo((client) => use(client.db(DB_NAME).collection("session")));

let adminSession: { cookie: string; rows: Document[] } | undefined;
let adminSessionRestored: Promise<unknown> | undefined;

/**
 * Signs the seeded admin in once per test file, before any test changes the
 * database, because hashing the password takes longer than most tests. The
 * session leaves the database until a test sends it.
 */
export async function prepareAdminSession(): Promise<void> {
  if (adminSession) return;
  const cookie = await signIn(ADMIN_EMAIL, ADMIN_PASSWORD);
  const rows = await sessions(async (collection) => {
    const found = await collection.find().toArray();
    await collection.deleteMany({});
    return found;
  });
  adminSession = { cookie, rows };
}

async function adminCookie(): Promise<string> {
  if (!adminSession) return signIn(ADMIN_EMAIL, ADMIN_PASSWORD);
  const { cookie, rows } = adminSession;
  adminSessionRestored ??= sessions((collection) =>
    collection.insertMany(rows),
  );
  await adminSessionRestored;
  return cookie;
}

async function createUser(): Promise<{ email: string; password: string }> {
  const { auth } = await import("@/lib/auth");
  const { db } = await import("@/lib/prisma");
  const email = `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const password = "IntegrationPassword1!";
  await auth.api.createUser({
    body: { name: "Integration user", email, password, role: "user" },
  });
  await db.user.updateMany({ where: { email }, data: { emailVerified: true } });
  return { email, password };
}

function cookieKey(role: string): string {
  const credentials = signedInMember();
  return credentials ? `member:${credentials.email}` : role;
}

async function sessionCookie(role: string): Promise<string> {
  const credentials = signedInMember();
  const key = cookieKey(role);
  const cached = cookieByRole.get(key);
  if (cached) return cached;
  let cookie: string;
  if (!credentials && role === "admin") {
    cookie = await adminCookie();
  } else {
    const { email, password } = credentials ?? (await createUser());
    cookie = await signIn(email, password);
  }
  cookieByRole.set(key, cookie);
  return cookie;
}

/** Sets the active organization of the actor's session through Better Auth, as the organization switcher does. */
export async function switchActiveOrganization(
  organizationId: string,
): Promise<void> {
  const { auth } = await import("@/lib/auth");
  const role = currentActor().user.role;
  const cookie = await sessionCookie(role);
  const { headers } = await auth.api.setActiveOrganization({
    body: { organizationId },
    headers: new Headers({ cookie }),
    returnHeaders: true,
  });
  const pairs = new Map(
    cookie.split("; ").map((pair) => [pair.slice(0, pair.indexOf("=")), pair]),
  );
  for (const setCookie of headers.getSetCookie()) {
    const pair = setCookie.split(";")[0];
    pairs.set(pair.slice(0, pair.indexOf("=")), pair);
  }
  cookieByRole.set(cookieKey(role), [...pairs.values()].join("; "));
}

export async function requestHeaders(): Promise<Headers> {
  const actor = currentActor();
  const headers = new Headers(
    forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
  );
  if (actor.signedIn) {
    headers.set("cookie", await sessionCookie(actor.user.role));
  }
  return headers;
}

export async function requestCookies() {
  const header = (await requestHeaders()).get("cookie") ?? "";
  const entries = header
    .split("; ")
    .filter(Boolean)
    .map((pair) => {
      const index = pair.indexOf("=");
      return { name: pair.slice(0, index), value: pair.slice(index + 1) };
    });
  return {
    get: (name: string) => entries.find((entry) => entry.name === name),
    getAll: () => entries,
    has: (name: string) => entries.some((entry) => entry.name === name),
    set: () => undefined,
    delete: () => undefined,
  };
}
